import json
import base64
import os
import requests
import logging
from pathlib import Path
from datetime import timedelta
from decimal import Decimal

from django.http import JsonResponse
from django.conf import settings
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from django.utils import timezone
from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import F, Q

from rest_framework import viewsets, status, filters, pagination
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated, AllowAny

from . import billing, serializers
from dateutil.relativedelta import relativedelta
from .models import FAQ, UserProfile, Design, Payment, Order
from .auth_utils import get_tokens_for_user
from .paypal_utils import (
    create_subscription_order_payload,
    create_checkout_order_payload,
    create_paypal_order,
    capture_paypal_order,
    validate_payment_mode,
)

try:
    from google.auth import default
    from google.oauth2 import service_account
    from google.cloud import aiplatform
    GOOGLE_CLOUD_AVAILABLE = True
except ImportError:
    GOOGLE_CLOUD_AVAILABLE = False

logger = logging.getLogger(__name__)


# ==================== Pagination ====================

class StandardResultsSetPagination(pagination.PageNumberPagination):
    page_size = 10
    page_size_query_param = 'page_size'
    max_page_size = 100


# ==================== Custom API Views ====================

@api_view(['GET'])
@permission_classes([AllowAny])
def getRoutes(request):
    """Welcome endpoint - list available routes"""
    routes = {
        'message': 'Welcome to Sneakr API',
        'version': '1.0.0',
        'endpoints': {
            'auth': {
                'signup': 'POST /api/auth/signup/',
                'signin': 'POST /api/auth/signin/',
                'profile': 'GET /api/auth/profile/',
            },
            'faqs': {
                'list': 'GET /api/faqs/',
                'search': 'GET /api/faqs/?search=keyword',
            },
            'designs': {
                'list': 'GET /api/designs/',
                'create': 'POST /api/designs/',
                'detail': 'GET /api/designs/<id>/',
                'update': 'PUT /api/designs/<id>/',
                'delete': 'DELETE /api/designs/<id>/',
            },
            'subscriptions': {
                'status': 'GET /api/subscriptions/status/',
                'create_order': 'POST /api/subscriptions/create-order/',
                'capture_order': 'POST /api/subscriptions/capture-order/',
            },
            'payments': {
                'list': 'GET /api/payments/',
                'history': 'GET /api/payments/history/',
            },
            'orders': {
                'list': 'GET /api/orders/',
                'create': 'POST /api/checkout/create-order/',
                'capture': 'POST /api/checkout/capture-order/',
            },
            'virtual_tryon': {
                'predict': 'POST /api/virtual-tryon/',
            }
        }
    }
    return Response(routes)


@csrf_exempt
@require_http_methods(["POST", "OPTIONS"])
def virtualTryOn(request):
    """Virtual Try-On endpoint using Google Vertex AI"""
    if not GOOGLE_CLOUD_AVAILABLE:
        return JsonResponse({
            'error': 'Google Cloud libraries not installed. Run: pip install google-cloud-aiplatform google-auth'
        }, status=500)
    
    try:
        if request.method == "OPTIONS":
            return JsonResponse({"ok": True}, status=200)

        # Parse request body
        data = json.loads(request.body)
        person_image_b64 = data.get('person_image')
        shoe_image_b64 = data.get('shoe_image')
        
        if not person_image_b64 or not shoe_image_b64:
            return JsonResponse({
                'error': 'Both person_image and shoe_image are required'
            }, status=400)
        
        # Initialize Vertex AI credentials
        BASE_DIR = Path(__file__).resolve().parent.parent.parent
        vertex_api_key = os.getenv('VERTEX_API_KEY', '').strip() or os.getenv('GOOGLE_API_KEY', '').strip()
        env_project_id = os.getenv('VERTEX_PROJECT_ID', '').strip()

        auth_mode = 'service-account'
        access_token = None
        project_id = env_project_id

        if vertex_api_key:
            auth_mode = 'api-key'
            if not project_id:
                return JsonResponse({
                    'error': 'VERTEX_PROJECT_ID is required when using VERTEX_API_KEY/GOOGLE_API_KEY'
                }, status=500)
        else:
            env_credentials_path = os.getenv('GOOGLE_APPLICATION_CREDENTIALS', '').strip()
            default_credentials_path = os.path.join(BASE_DIR, 'service-account.json')
            service_account_path = env_credentials_path or default_credentials_path

            if not os.path.exists(service_account_path):
                return JsonResponse({
                    'error': (
                        'Vertex credentials not found. Provide VERTEX_API_KEY + VERTEX_PROJECT_ID '
                        'or set GOOGLE_APPLICATION_CREDENTIALS/place service-account.json in the project root.'
                    )
                }, status=500)

            credentials = service_account.Credentials.from_service_account_file(
                service_account_path,
                scopes=['https://www.googleapis.com/auth/cloud-platform']
            )

            with open(service_account_path, 'r') as f:
                service_account_info = json.load(f)
                project_id = project_id or service_account_info.get('project_id')

            if not project_id:
                return JsonResponse({
                    'error': 'Project ID not found. Set VERTEX_PROJECT_ID or include it in service-account.json'
                }, status=500)

            from google.auth.transport.requests import Request
            credentials.refresh(Request())
            access_token = credentials.token
        
        # Clean base64 data
        person_image_b64_clean = person_image_b64.split(',')[-1] if ',' in person_image_b64 else person_image_b64
        shoe_image_b64_clean = shoe_image_b64.split(',')[-1] if ',' in shoe_image_b64 else shoe_image_b64
        
        base_url = f"https://us-central1-aiplatform.googleapis.com/v1/projects/{project_id}/locations/us-central1/publishers/google/models/virtual-try-on-001:predict"
        url = f"{base_url}?key={vertex_api_key}" if auth_mode == 'api-key' else base_url

        headers = {
            "Content-Type": "application/json"
        }
        if auth_mode == 'service-account':
            headers["Authorization"] = f"Bearer {access_token}"
        
        payload = {
            "instances": [
                {
                    "personImage": {
                        "image": {
                            "bytesBase64Encoded": person_image_b64_clean
                        }
                    },
                    "productImages": [
                        {
                            "image": {
                                "bytesBase64Encoded": shoe_image_b64_clean
                            }
                        }
                    ]
                }
            ]
        }
        
        try:
            response = requests.post(url, headers=headers, json=payload, timeout=60)
            
            if response.status_code == 200:
                result = response.json()
                
                if "predictions" in result and result["predictions"]:
                    prediction = result["predictions"][0]
                    
                    if "bytesBase64Encoded" in prediction:
                        result_image_b64 = prediction["bytesBase64Encoded"]
                        mime_type = prediction.get("mimeType", "image/png")
                        
                        return JsonResponse({
                            'success': True,
                            'result_image': f"data:{mime_type};base64,{result_image_b64}",
                            'api_used': 'vertex-ai-virtual-try-on'
                        })
                    else:
                        return JsonResponse({
                            'error': 'Expected bytesBase64Encoded in prediction',
                            'debug_info': str(prediction)
                        }, status=500)
                else:
                    return JsonResponse({
                        'error': 'No predictions found in response',
                        'debug_info': str(result)
                    }, status=500)
            else:
                return JsonResponse({
                    'error': f'Vertex AI Virtual Try-On API Error: {response.text}',
                    'status_code': response.status_code,
                }, status=response.status_code)
                
        except requests.exceptions.RequestException as e:
            return JsonResponse({
                'error': f'Network error: {str(e)}'
            }, status=500)
            
    except json.JSONDecodeError:
        return JsonResponse({'error': 'Invalid JSON'}, status=400)
    except Exception as e:
        logger.error(f"Virtual Try-On failed: {str(e)}")
        return JsonResponse({
            'error': f'Virtual Try-On failed: {str(e)}'
        }, status=500)


# ==================== Authentication Views ====================

@api_view(['POST'])
@permission_classes([AllowAny])
def sign_up(request):
    """User signup endpoint"""
    serializer_obj = serializers.SignUpSerializer(data=request.data)
    if serializer_obj.is_valid():
        user = serializer_obj.save()
        tokens = get_tokens_for_user(user)
        return Response(tokens, status=status.HTTP_201_CREATED)
    return Response(serializer_obj.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['POST'])
@permission_classes([AllowAny])
def sign_in(request):
    """User signin endpoint"""
    serializer_obj = serializers.SignInSerializer(data=request.data)
    if serializer_obj.is_valid():
        email = serializer_obj.validated_data['email']
        password = serializer_obj.validated_data['password']
        
        try:
            # Fetch user by email with profile
            user = User.objects.select_related('profile').get(email=email)
            
            # Verify password
            if not user.check_password(password):
                logger.warning(f"Invalid password for user {email}")
                return Response({'error': 'Invalid email or password'}, status=status.HTTP_401_UNAUTHORIZED)
            
            # Ensure profile exists
            if not hasattr(user, 'profile'):
                logger.error(f"User {email} has no profile, creating one")
                UserProfile.objects.get_or_create(user=user)
                user.refresh_from_db()
            
            # Generate tokens
            tokens = get_tokens_for_user(user)
            logger.info(f"User {email} signed in successfully")
            return Response(tokens, status=status.HTTP_200_OK)
            
        except User.DoesNotExist:
            logger.warning(f"Sign in attempt with non-existent email: {email}")
            return Response({'error': 'Invalid email or password'}, status=status.HTTP_401_UNAUTHORIZED)
        except Exception as e:
            logger.error(f"Sign in error for {email}: {str(e)}")
            return Response({'error': 'An error occurred during sign in'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    return Response(serializer_obj.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def user_profile(request):
    """Get current user profile"""
    serializer_obj = serializers.UserSerializer(request.user)
    return Response(serializer_obj.data)


# ==================== ViewSets - DRF Best Practices ====================

class FAQViewSet(viewsets.ReadOnlyModelViewSet):
    """FAQ ViewSet - Read-only"""
    queryset = FAQ.objects.all()
    serializer_class = serializers.FAQSerializer
    permission_classes = [AllowAny]
    pagination_class = StandardResultsSetPagination
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['question', 'answer']
    ordering_fields = ['order', 'created_at']
    ordering = ['order']


class DesignViewSet(viewsets.ModelViewSet):
    """Design ViewSet - Full CRUD"""
    serializer_class = serializers.DesignSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = StandardResultsSetPagination
    filter_backends = [filters.OrderingFilter]
    ordering_fields = ['created_at']
    ordering = ['-created_at']
    free_save_limit = 2
    
    def get_queryset(self):
        """Users see only their designs, admins see all"""
        user = self.request.user
        profile = getattr(user, 'profile', None)
        if (self.action not in ('update', 'partial_update', 'duplicate')
                and self.request.query_params.get('mine') != '1' and getattr(profile, 'role', None) == 'admin'):
            return Design.objects.all()
        return Design.objects.filter(user=user)

    def require_premium(self):
        if not UserProfile.has_premium(self.request.user):
            raise PermissionDenied({'error': 'Editing and duplicating saved designs requires Premium.'})

    def update(self, request, *args, **kwargs):
        # DRF routes PATCH through update as well.
        self.require_premium()
        return super().update(request, *args, **kwargs)

    @action(detail=True, methods=['post'])
    def duplicate(self, request, pk=None):
        self.require_premium()
        original = self.get_object()
        serializer = self.get_serializer(data={'design': original.design})
        serializer.is_valid(raise_exception=True)
        serializer.save(user=request.user)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    
    @transaction.atomic
    def perform_create(self, serializer):
        user = self.request.user
        # Serialize saves for this account on PostgreSQL and acquire the write lock on SQLite.
        User.objects.filter(pk=user.pk).update(last_login=F('last_login'))
        is_premium = UserProfile.has_premium(user)
        if not is_premium and Design.objects.filter(user=user).count() >= self.free_save_limit:
            raise PermissionDenied({
                'error': f'Free users can save up to {self.free_save_limit} designs. Upgrade for unlimited saves.',
            })
        serializer.save(user=user)


class PaymentViewSet(viewsets.ReadOnlyModelViewSet):
    """Payment ViewSet - Read-only"""
    serializer_class = serializers.PaymentSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = StandardResultsSetPagination
    filter_backends = [filters.OrderingFilter]
    ordering_fields = ['created_at', 'status']
    ordering = ['-created_at']
    
    def get_queryset(self):
        """Users see only their payments"""
        if self.request.query_params.get('mine') != '1' and self.request.user.profile.role == 'admin':
            return Payment.objects.all()
        return Payment.objects.filter(user=self.request.user)


class OrderViewSet(viewsets.ReadOnlyModelViewSet):
    """Order ViewSet - Read-only"""
    serializer_class = serializers.OrderSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = StandardResultsSetPagination
    filter_backends = [filters.OrderingFilter, filters.SearchFilter]
    search_fields = ['paypal_order_id', 'full_name']
    ordering_fields = ['created_at', 'status']
    ordering = ['-created_at']
    
    def get_queryset(self):
        """Users see only their orders"""
        if self.request.user.profile.role == 'admin':
            return Order.objects.all()
        return Order.objects.filter(user=self.request.user)


# ==================== PayPal Payment Endpoints ====================

def _payment_frontend_url(request):
    origin = request.headers.get('Origin')
    if settings.DEBUG and origin in ('http://localhost:3000', 'http://127.0.0.1:3000'):
        return origin
    return os.getenv('FRONTEND_URL', 'http://localhost:3000').rstrip('/')


def membership(profile):
    return {
        'tier': profile.current_tier, 'subscription_date': profile.subscription_date,
        'can_upgrade': profile.current_tier == 'free' and not profile.renewal_id,
        'plan': profile.billing_plan, 'ends_at': profile.premium_until,
        'auto_renew': bool(profile.renewal_id), 'canceled': profile.renewal_canceled,
        'renewal_available': billing.supports_renewal(),
    }


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def subscription_status(request):
    profile, _ = UserProfile.objects.get_or_create(user=request.user)
    review = request.query_params.get('billing') == '1'
    if profile.renewal_id and (profile.current_tier == 'free' or review):
        try:
            billing.sync_renewal(Payment.objects.get(user=request.user, paypal_order_id=profile.renewal_id))
            profile.refresh_from_db()
        except ValueError as exc:
            profile.refresh_from_db()
            return Response({**membership(profile), 'warning': str(exc)})
    elif review and profile.current_tier == 'free' and not settings.PAYPAL_DEMO_MODE:
        # Recover a Sandbox approval if the buyer closed PayPal before returning.
        pending = Payment.objects.filter(user=request.user, status='CREATED',
                                         paypal_order_id__startswith='I-').first()
        if pending:
            try:
                billing.sync_renewal(pending, pending=True)
            except ValueError as exc:
                profile.refresh_from_db()
                return Response({**membership(profile), 'warning': str(exc)})
            profile.refresh_from_db()
    return Response(membership(profile))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def cancel_subscription(request):
    profile = request.user.profile
    try:
        billing.cancel_renewal(profile)
    except ValueError as exc:
        return Response({'error': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
    return Response(membership(profile))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_subscription_order(request):
    plan = request.data.get('plan')
    if plan not in ('monthly', 'yearly'):
        return Response({'error': 'Invalid plan'}, status=status.HTTP_400_BAD_REQUEST)

    frontend_url = _payment_frontend_url(request)
    payload = create_subscription_order_payload(plan, frontend_url)
    try:
        demo = request.data.get('demo') is True
        validate_payment_mode(demo)
        if request.user.profile.renewal_id or UserProfile.has_premium(request.user):
            return Response({'error': 'You already have Premium. Refresh your plan.'}, status=409)
        if request.data.get('autoRenew') is True:
            order_data = billing.start_renewal(plan, payload['purchase_units'][0]['amount']['value'], frontend_url)
        else:
            order_data = create_paypal_order(payload, demo=demo)
    except ValueError as exc:
        return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    Payment.objects.create(
        user=request.user,
        paypal_order_id=order_data['id'],
        amount=payload['purchase_units'][0]['amount']['value'],
        subscription_months=1 if plan == 'monthly' else 12,
    )
    return Response(order_data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def capture_subscription_order(request):
    order_id = request.data.get('orderId')
    payment = Payment.objects.filter(user=request.user, paypal_order_id=order_id).first()
    if payment is None:
        return Response({'error': 'Subscription payment not found'}, status=status.HTTP_404_NOT_FOUND)

    try:
        validate_payment_mode(payment.paypal_order_id.startswith('DEMO-'))
        if payment.paypal_order_id.startswith(('I-', 'DEMO-I-')):
            billing.sync_renewal(payment)
            profile = UserProfile.objects.get(user=request.user)
            return Response({'success': True, 'subscription': profile.current_tier, **membership(profile)})
        if payment.status != 'COMPLETED':
            capture_paypal_order(payment)
    except ValueError as exc:
        return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    with transaction.atomic():
        completed = Payment.objects.filter(pk=payment.pk).exclude(status='COMPLETED').update(
            status='COMPLETED', updated_at=timezone.now(),
        )
        profile, _ = UserProfile.objects.select_for_update().get_or_create(user=request.user)
        if completed:
            now = timezone.now()
            start = max(now, profile.premium_until or now)
            profile.subscription = 'premium'
            profile.subscription_date = now
            profile.premium_until = start + relativedelta(months=payment.subscription_months)
            profile.billing_plan = 'monthly' if payment.subscription_months == 1 else 'yearly'
            profile.renewal_canceled = False
            profile.save()

    return Response({
        'success': True,
        'subscription': profile.current_tier,
        'subscription_date': profile.subscription_date,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_checkout_order(request):
    checkout = serializers.CheckoutOrderSerializer(data=request.data)
    if not checkout.is_valid():
        return Response({'error': 'Check your cart, shipping, and contact details.'}, status=status.HTTP_400_BAD_REQUEST)

    details = checkout.validated_data
    expected_total = details.pop('expected_total', None)
    items = details['line_items']
    unit_price = Decimal('120.00')
    subtotal = unit_price * sum(item['quantity'] for item in items)
    profile = getattr(request.user, 'profile', None)
    premium = profile is not None and profile.current_tier == 'premium'
    for item in items:
        serializers.validate_shoe_colors(item.get('layer_colors', {}).values(), premium)
        serializers.validate_shoe_materials(item.get('layer_materials', {}), item['model_name'], premium)
        preset = serializers.validate_preset(item.get('design_id'), item.get('design_name'), premium)
        item.update(design_id=preset, design_name=serializers.PRESETS[preset])
    details['design_name'] = items[0]['design_name']
    discount = (subtotal * Decimal('0.10')).quantize(Decimal('0.01')) if premium else Decimal('0.00')
    shipping = Decimal('15.00') if details['shipping_method'] == 'express' else Decimal('0.00')
    amount = subtotal - discount + shipping
    if expected_total is not None and expected_total != amount:
        return Response(
            {'error': 'Your checkout total changed. Refresh your account and review the cart before paying.'},
            status=status.HTTP_409_CONFLICT,
        )

    for item in items:
        item['unit_price'] = str(unit_price)

    frontend_url = _payment_frontend_url(request)
    payload = create_checkout_order_payload(str(amount), items, subtotal, discount, shipping, frontend_url)
    try:
        order_data = create_paypal_order(payload, demo=request.data.get('demo') is True)
    except ValueError as exc:
        return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    Order.objects.create(user=request.user, paypal_order_id=order_data['id'], amount=amount, **details)
    return Response(order_data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def capture_checkout_order(request):
    order_id = request.data.get('orderId')
    order = Order.objects.filter(user=request.user, paypal_order_id=order_id).first()
    if order is None:
        return Response({'error': 'Checkout order not found'}, status=status.HTTP_404_NOT_FOUND)

    demo = order.paypal_order_id.startswith('DEMO-')
    try:
        validate_payment_mode(demo)
        if order.status != 'COMPLETED':
            capture_paypal_order(order)
    except ValueError as exc:
        return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    Order.objects.filter(pk=order.pk).exclude(status='COMPLETED').update(
        status='COMPLETED', updated_at=timezone.now(),
    )
    return Response({
        'success': True,
        'orderId': order_id,
        'recordId': order.pk,
        'amount': str(order.amount),
        'currency': order.currency,
        'demo': demo,
    })

import base64
import json
from io import BytesIO
from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import override_settings
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from .logo_ai import LogoServiceError, generate_logo_image, suggest_logo_ideas


class SignupTests(APITestCase):
    def test_signup_creates_a_profile_and_returns_a_working_token(self):
        response = self.client.post('/api/auth/signup/', {
            'email': 'local-check@example.invalid',
            'password': 'OnlyUsedForLocalCheck123!',
            'full_name': 'Local Check',
        }, format='json')

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        profile = self.client.get('/api/auth/profile/')
        self.assertEqual(profile.status_code, status.HTTP_200_OK)
        self.assertEqual(profile.data['profile']['full_name'], 'Local Check')
        self.assertEqual(profile.data['profile']['role'], 'user')

class DesignSaveLimitTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='designer')
        self.client.force_authenticate(self.user)

    def save_design(self):
        return self.client.post('/api/designs/', {'design': {'modelId': 'adidas-samba'}}, format='json')

    def test_free_limit_uses_saved_designs_and_releases_a_slot_on_delete(self):
        self.assertEqual(self.save_design().status_code, status.HTTP_201_CREATED)
        second = self.save_design()
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)

        rejected = self.save_design()
        self.assertEqual(rejected.status_code, status.HTTP_403_FORBIDDEN)
        self.assertIn('2 designs', rejected.data['error'])
        listing = self.client.get('/api/designs/?mine=1&page_size=1')
        self.assertEqual(listing.data['count'], 2)
        self.assertEqual(len(listing.data['results']), 1)

        deleted = self.client.delete(f"/api/designs/{second.data['id']}/")
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(self.save_design().status_code, status.HTTP_201_CREATED)
        self.assertEqual(self.user.designs.count(), 2)

    def test_premium_can_save_a_third_design(self):
        profile = self.user.profile
        profile.subscription = 'premium'
        profile.save(update_fields=['subscription'])

        for _ in range(3):
            self.assertEqual(self.save_design().status_code, status.HTTP_201_CREATED)

    def test_personal_design_count_excludes_other_users_for_admins(self):
        profile = self.user.profile
        profile.role = 'admin'
        profile.save(update_fields=['role'])
        self.save_design()
        another_user = User.objects.create_user(username='another-designer')
        another_user.designs.create(design={'modelId': 'jordan1'})

        self.assertEqual(self.client.get('/api/designs/').data['count'], 2)
        self.assertEqual(self.client.get('/api/designs/?mine=1').data['count'], 1)


class LogoHelperTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='logo-designer')
        self.client.force_authenticate(self.user)

    def test_failed_request_returns_the_slot_and_usage_persists(self):
        image_request = {'action': 'image', 'prompt': 'A star', 'concept': 'A blue star'}
        with patch('base.logo_views.generate_logo_image', side_effect=LogoServiceError('Unavailable')):
            failed = self.client.post('/api/logo-helper/', image_request, format='json')
        self.assertEqual(failed.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertEqual(failed.data['remaining'], {'ideas': 3, 'image': 3})

        with patch('base.logo_views.generate_logo_image', return_value='data:image/png;base64,cG5n') as generate:
            for remaining in (2, 1, 0):
                result = self.client.post('/api/logo-helper/', image_request, format='json')
                self.assertEqual(result.status_code, status.HTTP_200_OK)
                self.assertEqual(result.data['remaining']['image'], remaining)
            self.assertEqual(self.client.post('/api/logo-helper/', image_request, format='json').status_code, 429)
            self.assertEqual(generate.call_count, 3)

        self.assertEqual(self.client.get('/api/logo-helper/').data['remaining'], {'ideas': 3, 'image': 0})

    def test_provider_returns_structured_ideas_and_transparent_logo(self):
        ideas = [{'name': f'Idea {i}', 'description': f'Description {i}'} for i in range(3)]
        logo = Image.new('RGBA', (52, 52))
        logo.paste((10, 180, 40, 255), (10, 10, 42, 42))
        image_data = BytesIO()
        logo.save(image_data, format='PNG')
        inline_png = {'mimeType': 'image/png', 'data': base64.b64encode(image_data.getvalue()).decode('ascii')}
        with patch('base.logo_ai._vertex_auth', return_value=('example-project', {})), patch('base.logo_ai.requests.post') as post:
            post.return_value.json.return_value = {'candidates': [{
                'finishReason': 'STOP', 'content': {'parts': [{'text': json.dumps(ideas)}]},
            }]}
            self.assertEqual(suggest_logo_ideas('A mountain'), ideas)
            self.assertTrue(post.call_args.args[0].endswith('gemini-3.5-flash-lite:generateContent'))

            post.return_value.json.return_value = {'candidates': [{
                'finishReason': 'STOP', 'content': {'parts': [{'inlineData': inline_png}]},
            }]}
            data_url = generate_logo_image('A mountain', 'A green silhouette')
            self.assertEqual(post.call_args.kwargs['json']['generationConfig']['imageConfig']['background'], 'TRANSPARENT')
        with Image.open(BytesIO(base64.b64decode(data_url.split(',', 1)[1]))) as result:
            self.assertEqual(result.size, (384, 384))
            self.assertEqual(result.getchannel('A').getextrema(), (0, 255))


@override_settings(PAYPAL_DEMO_MODE=True)
class PayPalDemoTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='demo-user')
        self.client.force_authenticate(self.user)

    def test_checkout_saves_server_price_and_reuses_completed_order(self):
        with patch('base.paypal_utils.requests.post') as paypal:
            created = self.client.post('/api/checkout/create-order/', {
                'demo': True, 'amount': '1.00', 'shippingMethod': 'express',
                'modelName': 'Air Force 1', 'email': 'demo@example.com',
                'fullName': 'Demo Shopper', 'address': '123 Sample Street',
                'city': 'Manila', 'state': 'Metro Manila', 'postalCode': '1000',
                'country': 'Philippines',
            }, format='json')
            self.assertEqual(created.status_code, status.HTTP_200_OK)
            order_id = created.data['id']
            self.assertTrue(order_id.startswith('DEMO-'))

            stranger = User.objects.create_user(username='different-user')
            self.client.force_authenticate(stranger)
            denied = self.client.post('/api/checkout/capture-order/', {'orderId': order_id})
            self.assertEqual(denied.status_code, status.HTTP_404_NOT_FOUND)

            self.client.force_authenticate(self.user)
            receipt = self.client.post('/api/checkout/capture-order/', {'orderId': order_id})
            retry = self.client.post('/api/checkout/capture-order/', {'orderId': order_id})
            self.assertEqual(receipt.status_code, status.HTTP_200_OK)
            self.assertEqual(receipt.data, retry.data)
            self.assertEqual(receipt.data['amount'], '135.00')
            self.assertTrue(receipt.data['demo'])
            order = self.client.get(f"/api/orders/{receipt.data['recordId']}/")
            self.assertEqual(order.data['status'], 'COMPLETED')
            self.assertEqual(order.data['line_items'][0]['size'], 'US 9')
            paypal.assert_not_called()

    def test_checkout_prices_premium_cart_and_saves_each_item(self):
        profile = self.user.profile
        profile.subscription = 'premium'
        profile.save(update_fields=['subscription'])
        items = [
            {'modelName': 'Air Force 1', 'size': 'US 8', 'quantity': 2, 'layerColors': {'upper': '#000000'}},
            {'modelName': 'Converse Chuck Taylor', 'designName': 'Plain', 'size': 'US 11', 'quantity': 1},
        ]
        checkout = {
            'demo': True, 'shippingMethod': 'express', 'items': items,
            'email': 'demo@example.com', 'fullName': 'Demo Shopper', 'address': '123 Sample Street',
            'city': 'Manila', 'state': 'Metro Manila', 'postalCode': '1000', 'country': 'Philippines',
        }
        with patch('base.views.create_paypal_order', return_value={'id': 'DEMO-CART', 'status': 'CREATED'}) as paypal:
            mismatch = self.client.post('/api/checkout/create-order/', {**checkout, 'expectedTotal': '375.00'}, format='json')
            self.assertEqual(mismatch.status_code, status.HTTP_409_CONFLICT)
            paypal.assert_not_called()

            created = self.client.post('/api/checkout/create-order/', {**checkout, 'expectedTotal': '339.00'}, format='json')
            self.assertEqual(created.status_code, status.HTTP_200_OK)
            purchase = paypal.call_args.args[0]['purchase_units'][0]
            self.assertEqual(purchase['amount']['value'], '339.00')
            self.assertEqual({label: money['value'] for label, money in purchase['amount']['breakdown'].items()}, {
                'item_total': '360.00', 'discount': '36.00', 'shipping': '15.00',
            })
            self.assertEqual([item['quantity'] for item in purchase['items']], ['2', '1'])

        capture = self.client.post('/api/checkout/capture-order/', {'orderId': created.data['id']})
        receipt = self.client.get(f"/api/orders/{capture.data['recordId']}/")
        self.assertEqual(receipt.data['amount'], '339.00')
        self.assertEqual([(item['size'], item['quantity']) for item in receipt.data['line_items']], [('US 8', 2), ('US 11', 1)])
        self.assertEqual(receipt.data['line_items'][0]['layer_colors'], {'upper': '#000000'})

    @override_settings(PAYPAL_DEMO_MODE=False)
    def test_sandbox_capture_checks_the_confirmed_amount(self):
        with patch('base.paypal_utils._post_paypal') as paypal:
            approval_url = 'https://www.sandbox.paypal.com/checkoutnow?token=SANDBOX-ORDER'
            paypal.return_value = {
                'id': 'SANDBOX-ORDER',
                'status': 'PAYER_ACTION_REQUIRED',
                'links': [{'rel': 'payer-action', 'href': approval_url}],
            }
            created = self.client.post('/api/subscription/create-order/', {'plan': 'monthly'})
            self.assertEqual(created.status_code, status.HTTP_200_OK)
            self.assertEqual(created.data['approvalUrl'], approval_url)
            context = paypal.call_args.kwargs['payload']['payment_source']['paypal']['experience_context']
            self.assertTrue(context['return_url'].endswith('/paypal/return/subscription'))
            self.assertTrue(context['cancel_url'].endswith('/subscription?payment=canceled'))
            capture = {'status': 'COMPLETED', 'amount': {'currency_code': 'USD', 'value': '1.00'}}
            paypal.return_value = {
                'status': 'COMPLETED',
                'purchase_units': [{'payments': {'captures': [capture]}}],
            }
            order = {'orderId': created.data['id']}
            rejected = self.client.post('/api/subscription/capture-order/', order)
            self.assertEqual(rejected.status_code, status.HTTP_400_BAD_REQUEST)
            self.user.profile.refresh_from_db()
            self.assertEqual(self.user.profile.subscription, 'free')

            capture['amount']['value'] = '9.99'
            completed = self.client.post('/api/subscription/capture-order/', order)
            self.assertEqual(completed.status_code, status.HTTP_200_OK)
            self.assertEqual(completed.data['subscription'], 'premium')

    def test_premium_upgrade_completes_once(self):
        with patch('base.paypal_utils.requests.post') as paypal:
            created = self.client.post('/api/subscription/create-order/', {
                'demo': True, 'plan': 'yearly',
            }, format='json')
            self.assertEqual(created.status_code, status.HTTP_200_OK)
            order = {'orderId': created.data['id']}
            captured = self.client.post('/api/subscription/capture-order/', order)
            retry = self.client.post('/api/subscription/capture-order/', order)
            self.assertEqual(captured.status_code, status.HTTP_200_OK)
            self.assertEqual(retry.data, captured.data)
            self.assertEqual(captured.data['subscription'], 'premium')
            history = self.client.get('/api/payments/history/').data['results']
            self.assertEqual(len(history), 1)
            self.assertEqual(history[0]['subscription_months'], 12)
            self.assertEqual(history[0]['status'], 'COMPLETED')
            paypal.assert_not_called()

    @override_settings(PAYPAL_DEMO_MODE=False)
    def test_demo_is_rejected_when_disabled(self):
        with patch('base.paypal_utils.requests.post') as paypal:
            rejected = self.client.post('/api/subscription/create-order/', {
                'demo': True, 'plan': 'monthly',
            }, format='json')
            self.assertEqual(rejected.status_code, status.HTTP_400_BAD_REQUEST)
            paypal.assert_not_called()

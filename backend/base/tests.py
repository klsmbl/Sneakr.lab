from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase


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
            paypal.assert_not_called()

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

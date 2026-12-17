"""Sandbox recurring billing. Existing Orders API purchases stay prepaid."""
from decimal import Decimal
from urllib.parse import quote, urlparse
from uuid import uuid4

import requests
from dateutil.relativedelta import relativedelta
from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from .models import Payment, UserProfile
from .paypal_utils import PAYPAL_API_BASE, get_paypal_access_token


def supports_renewal():
    return settings.PAYPAL_DEMO_MODE or PAYPAL_API_BASE == 'https://api-m.sandbox.paypal.com'


def paypal(method, path, payload=None, token=None):
    if not supports_renewal() or settings.PAYPAL_DEMO_MODE:
        raise ValueError('PayPal Sandbox is unavailable in the current payment mode.')
    headers = {'Authorization': f'Bearer {token or get_paypal_access_token()}'}
    if method == 'POST':
        headers['PayPal-Request-Id'] = str(uuid4())
    try:
        response = requests.request(method, f'{PAYPAL_API_BASE}/v1/{path}', json=payload,
                                    headers=headers, timeout=15)
        response.raise_for_status()
        return {} if response.status_code == 204 else response.json()
    except (requests.RequestException, ValueError) as exc:
        raise ValueError('PayPal could not confirm the subscription. Please retry.') from exc


def start_renewal(plan, amount, frontend):
    if not supports_renewal():
        raise ValueError('Automatic renewal is available in Sandbox only.')
    if settings.PAYPAL_DEMO_MODE:
        return {'id': f'DEMO-I-{uuid4().hex}', 'status': 'CREATED'}

    token = get_paypal_access_token()
    key = f'sneakr-sandbox-plan-{plan}-{amount}'
    plan_id = cache.get(key)
    if not plan_id:
        product = paypal('POST', 'catalogs/products', {
            'name': 'Sneakr.lab Premium', 'type': 'SERVICE',
        }, token)
        data = paypal('POST', 'billing/plans', {
            'product_id': product['id'], 'name': f'Sneakr.lab Premium {plan}', 'status': 'ACTIVE',
            'billing_cycles': [{
                'frequency': {'interval_unit': 'MONTH' if plan == 'monthly' else 'YEAR', 'interval_count': 1},
                'tenure_type': 'REGULAR', 'sequence': 1, 'total_cycles': 0,
                'pricing_scheme': {'fixed_price': {'value': amount, 'currency_code': 'USD'}},
            }],
            'payment_preferences': {'auto_bill_outstanding': False, 'payment_failure_threshold': 1},
        }, token)
        plan_id = data['id']
        cache.set(key, plan_id, 86400)
    data = paypal('POST', 'billing/subscriptions', {
        'plan_id': plan_id,
        'application_context': {
            'brand_name': 'Sneakr.lab', 'shipping_preference': 'NO_SHIPPING', 'user_action': 'SUBSCRIBE_NOW',
            'return_url': f'{frontend}/paypal/return/subscription',
            'cancel_url': f'{frontend}/subscription?payment=canceled',
        },
    }, token)
    for link in data.get('links', []):
        parsed = urlparse(link.get('href', ''))
        if link.get('rel') == 'approve' and parsed.scheme == 'https' and parsed.hostname in (
            'www.sandbox.paypal.com', 'sandbox.paypal.com',
        ):
            return {'id': data['id'], 'approvalUrl': link['href'], 'status': data['status']}
    raise ValueError('PayPal did not provide an approval link.')


def sync_renewal(payment, *, pending=False):
    """Only a confirmed payment can extend the period. A retry never adds time twice."""
    agreement = payment.paypal_order_id
    demo = agreement.startswith('DEMO-I-')
    if demo != settings.PAYPAL_DEMO_MODE:
        raise ValueError('The subscription belongs to a different payment mode.')
    if not demo:
        data = paypal('GET', 'billing/subscriptions/' + quote(agreement, safe=''))
        if pending and data.get('status') in ('APPROVAL_PENDING', 'APPROVED'):
            return
        info = data.get('billing_info', {})
        last = info.get('last_payment', {})
        amount = last.get('amount', {})
        if data.get('status') in ('CANCELLED', 'EXPIRED'):
            UserProfile.objects.filter(user=payment.user, renewal_id=agreement).update(
                renewal_id='', renewal_canceled=True)
            return
        if data.get('status') == 'ACTIVE' and not last:
            UserProfile.objects.filter(user=payment.user, renewal_id='').update(
                renewal_id=agreement, billing_plan='monthly' if payment.subscription_months == 1 else 'yearly')
        if data.get('status') != 'ACTIVE' or not last:
            raise ValueError('PayPal has not confirmed a payment yet. Please refresh shortly.')
        if amount.get('currency_code') != 'USD' or Decimal(amount.get('value', '0')) != payment.amount:
            raise ValueError('PayPal returned a different subscription price.')
        paid = parse_datetime(last.get('time', ''))
        if not paid:
            raise ValueError('Missing payment date.')
        end = parse_datetime(info.get('next_billing_time') or '') or paid + relativedelta(months=payment.subscription_months)
        if end > paid + relativedelta(months=payment.subscription_months, days=1):
            raise ValueError('Unexpected billing period from PayPal.')

    with transaction.atomic():
        profile = UserProfile.objects.select_for_update().get(user=payment.user)
        payment.refresh_from_db()
        first = payment.status != 'COMPLETED'
        if not first and profile.renewal_id != agreement:
            return
        if first and profile.renewal_id and profile.renewal_id != agreement:
            raise ValueError('Another subscription is already active.')
        if demo:
            paid = timezone.now() if first else profile.premium_until
            end = paid + relativedelta(months=payment.subscription_months)
            while end <= timezone.now():
                paid = end
                end += relativedelta(months=payment.subscription_months)
        if not first and profile.premium_until and (profile.premium_until > timezone.now() or end <= profile.premium_until):
            return
        if first:
            payment.status = 'COMPLETED'
            payment.save(update_fields=['status', 'updated_at'])
            profile.subscription_date = paid
        else:
            Payment.objects.get_or_create(user=payment.user, paypal_order_id=f'{agreement}-{int(paid.timestamp())}',
                defaults={'status': 'COMPLETED', 'amount': payment.amount, 'subscription_months': payment.subscription_months})
        profile.subscription = 'premium'
        profile.billing_plan = 'monthly' if payment.subscription_months == 1 else 'yearly'
        profile.renewal_id = agreement
        profile.renewal_canceled = False
        profile.premium_until = end
        profile.save()


def cancel_renewal(profile):
    agreement = profile.renewal_id
    if not agreement:
        return
    if not agreement.startswith('DEMO-I-'):
        path = 'billing/subscriptions/' + quote(agreement, safe='')
        if paypal('GET', path).get('status') not in ('CANCELLED', 'EXPIRED'):
            paypal('POST', path + '/cancel', {'reason': 'Member turned off automatic renewal.'})
    UserProfile.objects.filter(pk=profile.pk, renewal_id=agreement).update(renewal_id='', renewal_canceled=True)
    profile.refresh_from_db()

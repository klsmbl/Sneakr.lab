import os
import logging
from urllib.parse import quote, urlparse
from uuid import NAMESPACE_URL, uuid4, uuid5

from django.conf import settings

import requests

logger = logging.getLogger(__name__)

PAYPAL_API_BASE = os.getenv('PAYPAL_API_BASE', 'https://api-m.sandbox.paypal.com').rstrip('/')


def get_paypal_access_token() -> str:
    """Get PayPal access token and raise descriptive errors when auth fails."""
    paypal_client_id = os.getenv('PAYPAL_CLIENT_ID', '').strip()
    paypal_client_secret = os.getenv('PAYPAL_CLIENT_SECRET', '').strip()

    if not paypal_client_id or not paypal_client_secret:
        raise ValueError('PayPal credentials are missing. Set PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET.')

    logger.info('Requesting PayPal access token')

    try:
        token_response = requests.post(
            f"{PAYPAL_API_BASE}/v1/oauth2/token",
            auth=(paypal_client_id, paypal_client_secret),
            data={'grant_type': 'client_credentials'},
            timeout=20,
        )
    except requests.RequestException as exc:
        logger.error('PayPal auth request failed: %s', str(exc))
        raise ValueError('Unable to connect to PayPal authentication endpoint.') from exc

    try:
        token_payload = token_response.json()
    except ValueError as exc:
        logger.error('PayPal auth returned non-JSON response. Status=%s Body=%s', token_response.status_code, token_response.text)
        raise ValueError('PayPal authentication returned an invalid response.') from exc

    if token_response.status_code != 200:
        logger.error('PayPal auth failed. Status=%s Payload=%s', token_response.status_code, token_payload)
        error_description = token_payload.get('error_description') or token_payload.get('error') or 'Unknown PayPal auth error'
        raise ValueError(f'PayPal authentication failed: {error_description}')

    access_token = token_payload.get('access_token')
    if not access_token:
        logger.error('PayPal auth response missing access_token. Payload=%s', token_payload)
        raise ValueError('PayPal authentication succeeded but no access token was returned.')

    return access_token


def _create_order_payload(amount, description, frontend_url, flow):
    return {
        'intent': 'CAPTURE',
        'purchase_units': [{
            'amount': {'currency_code': 'USD', 'value': amount},
            'description': description,
        }],
        'payment_source': {
            'paypal': {
                'experience_context': {
                    'brand_name': 'Sneakr.lab',
                    'user_action': 'PAY_NOW',
                    'shipping_preference': 'NO_SHIPPING',
                    'return_url': f'{frontend_url}/paypal/return/{flow}',
                    'cancel_url': f'{frontend_url}/{flow}?payment=canceled',
                },
            },
        },
    }


def create_subscription_order_payload(plan, frontend_url):
    amount = '9.99' if plan == 'monthly' else '99.99'
    description = 'Sneakr.lab Premium - 1 Month' if plan == 'monthly' else 'Sneakr.lab Premium - 1 Year'
    return _create_order_payload(amount, description, frontend_url, 'subscription')


def create_checkout_order_payload(amount, items, subtotal, discount, shipping, frontend_url):
    payload = _create_order_payload(amount, 'Sneakr.lab custom sneakers', frontend_url, 'checkout')
    purchase = payload['purchase_units'][0]
    purchase['amount']['breakdown'] = {
        'item_total': {'currency_code': 'USD', 'value': str(subtotal)},
        'discount': {'currency_code': 'USD', 'value': str(discount)},
        'shipping': {'currency_code': 'USD', 'value': str(shipping)},
    }
    purchase['items'] = [
        {
            'name': f"{item['size']} - {item['model_name']}"[:127],
            'quantity': str(item['quantity']),
            'unit_amount': {'currency_code': 'USD', 'value': item['unit_price']},
        }
        for item in items
    ]
    return payload


def validate_payment_mode(demo):
    if demo != settings.PAYPAL_DEMO_MODE:
        raise ValueError('This payment does not match the server payment mode.')


def _post_paypal(path, *, payload=None, request_id=None):
    headers = {'Authorization': f'Bearer {get_paypal_access_token()}'}
    if request_id:
        headers['PayPal-Request-Id'] = request_id
    try:
        response = requests.post(
            f'{PAYPAL_API_BASE}/v2/checkout/orders{path}',
            json=payload, headers=headers, timeout=20,
        )
        data = response.json()
    except (requests.RequestException, ValueError) as exc:
        raise ValueError('PayPal is temporarily unavailable. Please try again.') from exc

    if response.status_code not in (200, 201):
        raise ValueError(data.get('message') or 'PayPal could not process this payment.')
    return data


def create_paypal_order(payload, *, demo):
    validate_payment_mode(demo)
    if demo:
        return {'id': f'DEMO-{uuid4().hex}', 'status': 'CREATED'}

    data = _post_paypal('', payload=payload, request_id=str(uuid4()))
    if not data.get('id') or not data.get('status'):
        raise ValueError('PayPal did not return an order ID.')
    sandbox = urlparse(PAYPAL_API_BASE).hostname == 'api-m.sandbox.paypal.com'
    approval_hosts = {'www.sandbox.paypal.com', 'sandbox.paypal.com'} if sandbox else {'www.paypal.com'}
    for link in data.get('links', []):
        if link.get('rel') not in ('payer-action', 'approve'):
            continue
        approval_url = link.get('href', '')
        parsed = urlparse(approval_url)
        if parsed.scheme == 'https' and parsed.netloc in approval_hosts:
            return {'id': data['id'], 'status': data['status'], 'approvalUrl': approval_url}

    raise ValueError('PayPal did not return a checkout approval link.')


def capture_paypal_order(record):
    order_id = record.paypal_order_id
    if order_id.startswith('DEMO-'):
        return

    data = _post_paypal(
        f'/{quote(order_id, safe="")}/capture',
        payload={},
        request_id=str(uuid5(NAMESPACE_URL, f'sneakr.lab/paypal/capture/{order_id}')),
    )
    for unit in data.get('purchase_units', []):
        for capture in unit.get('payments', {}).get('captures', []):
            amount = capture.get('amount', {})
            if (
                data.get('status') == 'COMPLETED'
                and capture.get('status') == 'COMPLETED'
                and amount.get('currency_code') == record.currency
                and amount.get('value') == str(record.amount)
            ):
                return
    raise ValueError('PayPal did not confirm the expected payment amount.')

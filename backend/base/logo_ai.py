import base64
import binascii
import json
import logging
import os
from io import BytesIO
from urllib.parse import quote

import google.auth
import requests
from django.conf import settings
from google.auth import exceptions as auth_errors
from google.auth.transport.requests import Request
from google.oauth2 import service_account
from PIL import Image, UnidentifiedImageError
from rest_framework import status


logger = logging.getLogger(__name__)
CLOUD_SCOPE = ['https://www.googleapis.com/auth/cloud-platform']


class LogoServiceError(Exception):
    def __init__(self, message, status_code=status.HTTP_502_BAD_GATEWAY):
        super().__init__(message)
        self.status_code = status_code


def _vertex_auth():
    project = os.getenv('VERTEX_PROJECT_ID', '').strip()
    api_key = os.getenv('VERTEX_API_KEY', '').strip() or os.getenv('GOOGLE_API_KEY', '').strip()
    unavailable = status.HTTP_503_SERVICE_UNAVAILABLE
    if api_key:
        if not project:
            raise LogoServiceError('The logo service needs a Google Cloud project ID.', unavailable)
        return project, {'x-goog-api-key': api_key}

    legacy_key = settings.BASE_DIR.parent / 'service-account.json'
    if not os.getenv('GOOGLE_APPLICATION_CREDENTIALS') and legacy_key.is_file():
        credentials = service_account.Credentials.from_service_account_file(str(legacy_key), scopes=CLOUD_SCOPE)
        project = project or credentials.project_id
    else:
        credentials, default_project = google.auth.default(scopes=CLOUD_SCOPE)
        project = project or default_project
    if not project:
        raise LogoServiceError('The logo service needs a Google Cloud project ID.', unavailable)
    credentials.refresh(Request())
    return project, {'Authorization': f'Bearer {credentials.token}'}


def _generate_content(model, prompt, config):
    try:
        project, headers = _vertex_auth()
    except (auth_errors.GoogleAuthError, OSError, ValueError) as exc:
        raise LogoServiceError('Vertex AI credentials are unavailable for the logo service.', status.HTTP_503_SERVICE_UNAVAILABLE) from exc

    endpoint = f'https://aiplatform.googleapis.com/v1/projects/{quote(project, safe="")}/locations/global/publishers/google/models/{model}:generateContent'
    try:
        response = requests.post(endpoint, headers=headers, timeout=(5, 60), json={
            'contents': [{'role': 'user', 'parts': [{'text': prompt}]}],
            'generationConfig': config,
        })
        response.raise_for_status()
        data = response.json()
    except requests.HTTPError as exc:
        logger.warning('Vertex logo request failed for %s with HTTP %s', model, response.status_code)
        if response.status_code in (401, 403, 404):
            raise LogoServiceError('The Google Cloud project could not access the logo model.', status.HTTP_503_SERVICE_UNAVAILABLE) from exc
        raise LogoServiceError('The logo service could not complete the request. Please try again.') from exc
    except (requests.RequestException, ValueError) as exc:
        raise LogoServiceError('The logo service is temporarily unavailable. Please try again.') from exc

    for candidate in data.get('candidates', []):
        if candidate.get('finishReason') == 'STOP':
            return [part for part in candidate.get('content', {}).get('parts', []) if not part.get('thought')]
    raise LogoServiceError('No logo result was returned. Try a different description.')


def suggest_logo_ideas(prompt):
    parts = _generate_content(
        'gemini-3.5-flash-lite',
        f'Suggest three distinct, original logo concepts for a small sneaker decal based on this request: {json.dumps(prompt)}. Give each concept a short name and a one-sentence visual description. Use simple silhouettes that remain clear when small.',
        {
            'responseMimeType': 'application/json',
            'responseSchema': {
                'type': 'ARRAY', 'minItems': 3, 'maxItems': 3,
                'items': {
                    'type': 'OBJECT',
                    'properties': {'name': {'type': 'STRING'}, 'description': {'type': 'STRING'}},
                    'required': ['name', 'description'],
                },
            },
        },
    )
    try:
        ideas = json.loads(''.join(part.get('text', '') for part in parts))
        if not isinstance(ideas, list) or len(ideas) != 3:
            raise ValueError('Expected three ideas')
        cleaned = [{'name': idea['name'].strip()[:60], 'description': idea['description'].strip()[:300]} for idea in ideas]
        if not all(idea['name'] and idea['description'] for idea in cleaned):
            raise ValueError('Incomplete ideas')
        return cleaned
    except (ValueError, TypeError, KeyError, AttributeError) as exc:
        raise LogoServiceError('The logo service returned incomplete ideas. Please try again.') from exc


def generate_logo_image(prompt, concept):
    parts = _generate_content(
        'gemini-nano-banana-3',
        f'Generate one isolated logo for a small sneaker decal. Original request: {json.dumps(prompt)}. Selected concept: {json.dumps(concept)}. Use a clear silhouette on a fully transparent background. Show only the logo without a shoe, shadow, border, or mockup.',
        {
            'responseModalities': ['IMAGE'],
            'thinkingConfig': {'thinkingLevel': 'MEDIUM'},
            'imageConfig': {
                'aspectRatio': '1:1', 'imageSize': '1K', 'background': 'TRANSPARENT',
                'imageOutputOptions': {'mimeType': 'image/png'},
            },
        },
    )
    for part in parts:
        image = part.get('inlineData', {})
        if image.get('mimeType') == 'image/png' and image.get('data'):
            try:
                with Image.open(BytesIO(base64.b64decode(image['data'], validate=True))) as source:
                    rgba = source.convert('RGBA')
                alpha = rgba.getchannel('A')
                bounds = alpha.getbbox()
                if not bounds or alpha.getextrema()[0] == 255:
                    raise LogoServiceError('The logo came back without a transparent background. Try another idea.')
                logo = rgba.crop(bounds)
                logo.thumbnail((352, 352), Image.Resampling.LANCZOS)
                canvas = Image.new('RGBA', (384, 384))
                canvas.paste(logo, ((384 - logo.width) // 2, (384 - logo.height) // 2))
                output = BytesIO()
                canvas.save(output, format='PNG', optimize=True)
                return 'data:image/png;base64,' + base64.b64encode(output.getvalue()).decode('ascii')
            except (UnidentifiedImageError, Image.DecompressionBombError, OSError, binascii.Error) as exc:
                raise LogoServiceError('The logo service returned an invalid image. Please try again.') from exc
    raise LogoServiceError('No logo image was returned. Try another idea.')

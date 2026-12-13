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

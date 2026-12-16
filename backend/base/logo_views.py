from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import Count, F
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .logo_ai import LogoServiceError, generate_logo_image, suggest_logo_ideas
from .models import LogoGeneration, UserProfile


FREE_DAILY_LIMIT = 3


class LogoRequestSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=LogoGeneration.Kind.values)
    prompt = serializers.CharField(max_length=240)
    concept = serializers.CharField(max_length=300, required=False)

    def validate(self, data):
        if data['action'] == LogoGeneration.Kind.IMAGE and not data.get('concept'):
            raise serializers.ValidationError('Choose a logo idea first.')
        return data


def _remaining(user, day, premium):
    if premium:
        return {'ideas': None, 'image': None}

    usage = LogoGeneration.objects.filter(user=user, day=day).values('kind').annotate(total=Count('pk'))
    counts = {entry['kind']: entry['total'] for entry in usage}
    return {kind: max(0, FREE_DAILY_LIMIT - counts.get(kind, 0)) for kind in LogoGeneration.Kind.values}


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def logo_helper(request):
    user = request.user
    day = timezone.localdate()
    if request.method == 'GET':
        premium = UserProfile.objects.filter(user=user, subscription='premium').exists()
        return Response({'remaining': _remaining(user, day, premium)})

    serializer = LogoRequestSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    action = serializer.validated_data['action']
    prompt = serializer.validated_data['prompt']
    reservation = None
    with transaction.atomic():
        # Lock the account before counting and reserving a slot, including on SQLite.
        User.objects.filter(pk=user.pk).update(last_login=F('last_login'))
        premium = UserProfile.objects.filter(user=user, subscription='premium').exists()
        if not premium:
            remaining = _remaining(user, day, premium)
            if remaining[action] == 0:
                return Response({
                    'error': 'You have used all three free requests for this action today.',
                    'remaining': remaining,
                }, status=status.HTTP_429_TOO_MANY_REQUESTS)
            reservation = LogoGeneration.objects.create(user=user, day=day, kind=action)

    try:
        if action == LogoGeneration.Kind.IDEAS:
            result = {'ideas': suggest_logo_ideas(prompt)}
        else:
            result = {'logoUrl': generate_logo_image(prompt, serializer.validated_data['concept'])}
    except LogoServiceError as exc:
        if reservation is not None:
            reservation.delete()
        return Response({'error': str(exc), 'remaining': _remaining(user, day, premium)}, status=exc.status_code)

    return Response({**result, 'remaining': _remaining(user, day, premium)})

import re

from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from django.contrib.auth.models import User
from django.db import transaction
from .models import UserProfile, Design, Payment, Order, FAQ


class FAQSerializer(serializers.ModelSerializer):
    class Meta:
        model = FAQ
        fields = ['id', 'question', 'answer', 'order', 'created_at', 'updated_at']
        read_only_fields = ['created_at', 'updated_at']


class UserProfileSerializer(serializers.ModelSerializer):
    subscription = serializers.CharField(source='current_tier', read_only=True)
    email = serializers.SerializerMethodField()
    
    class Meta:
        model = UserProfile
        fields = ['id', 'email', 'role', 'subscription', 'subscription_date', 'full_name', 'created_at']
    
    def get_email(self, obj):
        return obj.user.email


class UserSerializer(serializers.ModelSerializer):
    profile = UserProfileSerializer(read_only=True)
    
    class Meta:
        model = User
        fields = ['id', 'email', 'username', 'first_name', 'last_name', 'profile']


class SignUpSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8)
    full_name = serializers.CharField(required=False, allow_blank=True)

    def validate_email(self, value):
        """Ensure email is unique"""
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError("User with this email already exists.")
        return value

    @transaction.atomic
    def create(self, validated_data):
        email = validated_data['email']
        password = validated_data['password']
        user = User.objects.create_user(
            username=email,
            email=email,
            password=password
        )

        profile = user.profile
        profile.full_name = validated_data.get('full_name', '')
        profile.save(update_fields=['full_name'])

        return user


class SignInSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)


# Air Force 1 uses the original asset ID in existing saved designs.
FREE_MODEL_ID = 'adidas-samba'
MODEL_NAMES = {
    FREE_MODEL_ID: 'Air Force 1',
    'nike-alphafly': 'Nike Air Zoom Alphafly',
    'jordan1': 'Air Jordan 1 Retro High OG',
    'converse-chuck': 'Converse Chuck Taylor All Star',
}


FREE_COLORS = frozenset({'#000000', '#FFFFFF', '#C41E3A', '#0066B3', '#228B22'})
MATERIALS = ('standard', 'leather', 'suede', 'metallic')
PRESETS = {'plain': 'Plain', 'stripes': 'Stripes', 'camo': 'Camo', 'gradient': 'Gradient', 'vintage': 'Vintage'}
FREE_PRESETS = {'plain', 'stripes'}


def validate_preset(preset_id, name, premium):
    # Older carts only stored the display name.
    if preset_id is None:
        preset_id = (name or 'Plain').lower() if isinstance(name, str) or name is None else ''
    if not isinstance(preset_id, str) or preset_id not in PRESETS:
        raise serializers.ValidationError({'error': 'Choose a supported design preset.'})
    if name not in (None, '', PRESETS[preset_id]):
        raise serializers.ValidationError({'error': 'The selected preset and name do not match.'})
    if preset_id not in FREE_PRESETS and not premium:
        raise PermissionDenied({'error': 'Choose Plain or Stripes, or upgrade for advanced presets.'})
    return preset_id


MATERIAL_ZONES = {
    'adidas-samba': {'upper', 'midsole', 'sole', 'accent', 'laces', 'midsoleRim', 'stitching', 'heel'},
    'jordan1': {'upper', 'midsole', 'sole', 'accent', 'laces', 'midsoleRim', 'stitching', 'logo'},
    'nike-alphafly': {'upper', 'sole', 'stitching', 'accent', 'laces', 'midsoleRim'},
    'converse-chuck': {'LEATHER_MAIN', 'EYELETS', 'HEELCAP', 'INSOLE', 'LACES', 'MIDSOLE.001',
                       'OUTERSOLE', 'STITCHES', 'TAGS', 'TOETIP', 'TONGUE'},
}


def validate_shoe_materials(layers, model_name, premium):
    model_id = next((key for key, name in MODEL_NAMES.items() if name == model_name), None)
    if not isinstance(layers, dict) or not layers.keys() <= MATERIAL_ZONES.get(model_id, set()):
        raise serializers.ValidationError({'error': 'Choose materials for valid parts of this sneaker.'})
    for material in layers.values():
        if material not in MATERIALS:
            raise serializers.ValidationError({'error': 'Choose a supported sneaker material.'})
        if material != 'standard' and not premium:
            raise PermissionDenied({'error': 'Choose Standard for every part or upgrade to use Premium materials.'})


def validate_shoe_colors(colors, premium):
    for color in colors:
        if not isinstance(color, str) or not re.fullmatch(r'#[0-9a-fA-F]{6}', color):
            raise serializers.ValidationError('Choose a valid six-digit hex color.')
        if not premium and color.upper() not in FREE_COLORS:
            raise PermissionDenied({
                'error': 'This design uses Premium colors. Choose colors from the free palette or upgrade.',
            })


class DesignSerializer(serializers.ModelSerializer):
    def validate_design(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError('Expected a sneaker design.')
        model_id = value.get('modelId')
        if model_id in ('airforce', 'airforce-new'):
            model_id = FREE_MODEL_ID
        if not isinstance(model_id, str) or model_id not in MODEL_NAMES:
            raise serializers.ValidationError('Select a supported sneaker model.')
        user = self.context['request'].user
        premium = UserProfile.has_premium(user)
        if model_id != FREE_MODEL_ID and not premium:
            raise PermissionDenied({'error': 'Free accounts can customize Air Force 1. Upgrade to unlock all models.'})
        layers = value.get('layerColors', {})
        if not isinstance(layers, dict):
            raise serializers.ValidationError('Expected a color for each sneaker part.')
        validate_shoe_colors([value.get('accentColor', '#FFFFFF'), *layers.values()], premium)
        validate_shoe_materials(value.get('layerMaterials', {}), MODEL_NAMES[model_id], premium)
        preset = validate_preset(value.get('designId'), value.get('designName'), premium)
        return {**value, 'modelId': model_id, 'modelName': MODEL_NAMES[model_id],
                'designId': preset, 'designName': PRESETS[preset]}

    class Meta:
        model = Design
        fields = ['id', 'design', 'created_at', 'updated_at']
        read_only_fields = ['created_at', 'updated_at']


class PaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = ['id', 'paypal_order_id', 'amount', 'currency', 'status', 'subscription_months', 'created_at', 'updated_at']
        read_only_fields = ['created_at', 'updated_at']


class CheckoutItemSerializer(serializers.Serializer):
    designId = serializers.ChoiceField(source='design_id', choices=list(PRESETS), required=False)
    modelName = serializers.CharField(source='model_name', max_length=255)
    designName = serializers.CharField(source='design_name', max_length=255, required=False, allow_blank=True)
    size = serializers.ChoiceField(choices=[f'US {size}' for size in range(7, 13)])
    quantity = serializers.IntegerField(min_value=1, max_value=10)
    layerColors = serializers.DictField(
        source='layer_colors', child=serializers.RegexField(r'^#[0-9a-fA-F]{6}$'), required=False,
    )
    layerMaterials = serializers.DictField(
        source='layer_materials', child=serializers.ChoiceField(choices=MATERIALS), required=False,
    )
    logoPrompt = serializers.CharField(source='logo_prompt', max_length=255, required=False, allow_blank=True)


class CheckoutOrderSerializer(serializers.Serializer):
    designId = serializers.ChoiceField(source='design_id', choices=list(PRESETS), required=False, write_only=True)
    shippingMethod = serializers.ChoiceField(source='shipping_method', choices=('standard', 'express'))
    items = CheckoutItemSerializer(source='line_items', many=True, required=False, allow_empty=False, max_length=100)
    expectedTotal = serializers.DecimalField(source='expected_total', max_digits=10, decimal_places=2, required=False)
    modelName = serializers.CharField(source='model_name', max_length=255, required=False)
    designName = serializers.CharField(source='design_name', max_length=255, required=False, allow_blank=True, allow_null=True)
    designImage = serializers.URLField(source='design_image', required=False, allow_blank=True, allow_null=True)
    email = serializers.EmailField()
    fullName = serializers.CharField(source='full_name', max_length=255)
    address = serializers.CharField(max_length=255)
    city = serializers.CharField(max_length=255)
    state = serializers.CharField(max_length=255)
    postalCode = serializers.CharField(source='postal_code', max_length=20)
    country = serializers.CharField(max_length=255)

    def validate(self, data):
        items = data.get('line_items')
        legacy_preset = data.pop('design_id', None)
        if items is None:
            if not data.get('model_name'):
                raise serializers.ValidationError({'items': 'Add at least one shoe to check out.'})
            # Older clients submitted a single shoe, shown as US 9 in their checkout.
            items = [{
                'model_name': data['model_name'], 'design_name': data.get('design_name'), 'design_id': legacy_preset,
                'size': 'US 9', 'quantity': 1,
            }]
            data['line_items'] = items

        data['model_name'] = items[0]['model_name']
        data['design_name'] = items[0].get('design_name')
        return data


class OrderSerializer(serializers.ModelSerializer):
    class Meta:
        model = Order
        fields = [
            'id', 'paypal_order_id', 'amount', 'currency', 'status',
            'shipping_method', 'model_name', 'design_name', 'design_image', 'line_items',
            'email', 'full_name', 'address', 'city', 'state', 'postal_code', 'country',
            'tracking_number', 'created_at', 'updated_at'
        ]
        read_only_fields = ['created_at', 'updated_at']


class SubscriptionStatusSerializer(serializers.Serializer):
    tier = serializers.CharField()
    subscription_date = serializers.DateTimeField()
    can_upgrade = serializers.BooleanField()

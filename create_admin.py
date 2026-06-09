#!/usr/bin/env python
"""
Запустить один раз для создания тестового пользователя:
  python create_admin.py
"""
import os
import sys
import hashlib

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'movies_admin.settings')

import django
django.setup()

from api.models import User

username = 'admin'
password = 'admin123'
password_hash = hashlib.sha256(password.encode()).hexdigest()

user, created = User.objects.get_or_create(
    username=username,
    defaults={'password_hash': password_hash}
)

if created:
    print(f'✅ Пользователь создан: {username} / {password}')
else:
    user.password_hash = password_hash
    user.save()
    print(f'✅ Пароль обновлён: {username} / {password}')

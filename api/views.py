import json
import os
import hashlib

from django.conf import settings
from django.core.files.storage import default_storage
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt

from .models import User, Genre, Movie


# ─── Helpers ────────────────────────────────────────────────────────────────

def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode()).hexdigest()


def require_auth(view_func):
    """Check session auth — applied AFTER csrf_exempt."""
    def wrapper(request, *args, **kwargs):
        if not request.session.get('user_id'):
            return JsonResponse({'error': 'Unauthorized'}, status=401)
        return view_func(request, *args, **kwargs)
    wrapper.__name__ = view_func.__name__
    return wrapper


def json_response(data, status=200):
    return JsonResponse(data, status=status, safe=False)


def delete_media_file(path_str: str):
    """Delete a media file given its relative path stored in DB."""
    if not path_str:
        return
    candidates = [
        os.path.join(settings.MEDIA_ROOT, path_str),
        os.path.join(settings.MEDIA_ROOT, path_str.lstrip('/')),
    ]
    for p in candidates:
        if os.path.isfile(p):
            try:
                os.remove(p)
            except OSError:
                pass
            return


# ─── Auth ────────────────────────────────────────────────────────────────────

@csrf_exempt
def login_view(request):
    if request.method != 'POST':
        return json_response({'error': 'POST required'}, 405)

    try:
        data = json.loads(request.body)
    except json.JSONDecodeError:
        return json_response({'error': 'Invalid JSON'}, 400)

    username = data.get('username', '').strip()
    password = data.get('password', '')

    if not username or not password:
        return json_response({'error': 'Заполните все поля'}, 400)

    try:
        user = User.objects.get(username=username)
    except User.DoesNotExist:
        return json_response({'error': 'Неверный логин или пароль'}, 401)

    if user.password_hash != hash_password(password):
        return json_response({'error': 'Неверный логин или пароль'}, 401)

    request.session.cycle_key()
    request.session['user_id'] = user.id
    request.session['username'] = user.username
    request.session.save()
    return json_response({'message': 'OK', 'username': user.username})


@csrf_exempt
def logout_view(request):
    request.session.flush()
    return json_response({'message': 'OK'})


def check_auth(request):
    if request.session.get('user_id'):
        return json_response({'authenticated': True, 'username': request.session.get('username')})
    return json_response({'authenticated': False})


# ─── Genres ──────────────────────────────────────────────────────────────────

@csrf_exempt
@require_auth
def genres_list(request):
    if request.method == 'GET':
        genres = list(Genre.objects.all().values('id', 'name', 'description'))
        for g in genres:
            g['movies_count'] = Movie.objects.filter(genre_id=g['id']).count()
        return json_response(genres)

    if request.method == 'POST':
        try:
            data = json.loads(request.body)
        except json.JSONDecodeError:
            return json_response({'error': 'Invalid JSON'}, 400)

        name = data.get('name', '').strip()
        description = data.get('description', '').strip()

        if not name:
            return json_response({'error': 'Название обязательно'}, 400)

        if Genre.objects.filter(name=name).exists():
            return json_response({'error': 'Жанр с таким названием уже существует'}, 400)

        genre = Genre.objects.create(name=name, description=description)
        return json_response({'id': genre.id, 'name': genre.name, 'description': genre.description}, 201)

    return json_response({'error': 'Method not allowed'}, 405)


@csrf_exempt
@require_auth
def genre_detail(request, pk):
    try:
        genre = Genre.objects.get(pk=pk)
    except Genre.DoesNotExist:
        return json_response({'error': 'Жанр не найден'}, 404)

    if request.method == 'GET':
        return json_response({
            'id': genre.id,
            'name': genre.name,
            'description': genre.description,
            'movies_count': Movie.objects.filter(genre=genre).count(),
        })

    if request.method in ('PUT', 'PATCH'):
        try:
            data = json.loads(request.body)
        except json.JSONDecodeError:
            return json_response({'error': 'Invalid JSON'}, 400)

        name = data.get('name', genre.name).strip()
        description = data.get('description', genre.description).strip()

        if not name:
            return json_response({'error': 'Название обязательно'}, 400)

        if Genre.objects.filter(name=name).exclude(pk=pk).exists():
            return json_response({'error': 'Жанр с таким названием уже существует'}, 400)

        genre.name = name
        genre.description = description
        genre.save()
        return json_response({'id': genre.id, 'name': genre.name, 'description': genre.description})

    if request.method == 'DELETE':
        if Movie.objects.filter(genre=genre).exists():
            return json_response({'error': 'Нельзя удалить жанр — к нему привязаны фильмы'}, 400)
        genre.delete()
        return json_response({'message': 'Удалено'})

    return json_response({'error': 'Method not allowed'}, 405)


# ─── Movies ──────────────────────────────────────────────────────────────────

def movie_to_dict(movie: Movie) -> dict:
    return {
        'id': movie.id,
        'title': movie.title,
        'description': movie.description,
        'release_year': movie.release_year,
        'genre_id': movie.genre_id,
        'genre_name': movie.genre.name,
        'poster_path': movie.poster_path,
        'trailer_path': movie.trailer_path,
        'poster_url': f'/media/{movie.poster_path}' if movie.poster_path else '',
        'trailer_url': f'/media/{movie.trailer_path}' if movie.trailer_path else '',
    }


@csrf_exempt
@require_auth
def movies_list(request):
    if request.method == 'GET':
        qs = Movie.objects.select_related('genre').all()

        search = request.GET.get('search', '').strip()
        if search:
            qs = qs.filter(title__icontains=search)

        genre_id = request.GET.get('genre_id', '').strip()
        if genre_id:
            qs = qs.filter(genre_id=genre_id)

        year_from = request.GET.get('year_from', '').strip()
        year_to = request.GET.get('year_to', '').strip()
        if year_from and year_from.isdigit():
            qs = qs.filter(release_year__gte=int(year_from))
        if year_to and year_to.isdigit():
            qs = qs.filter(release_year__lte=int(year_to))

        return json_response([movie_to_dict(m) for m in qs])

    if request.method == 'POST':
        title = request.POST.get('title', '').strip()
        description = request.POST.get('description', '').strip()
        release_year = request.POST.get('release_year', '').strip()
        genre_id = request.POST.get('genre_id', '').strip()

        if not title:
            return json_response({'error': 'Название обязательно'}, 400)
        if not release_year or not release_year.lstrip('-').isdigit():
            return json_response({'error': 'Год выпуска должен быть числом'}, 400)
        if not genre_id:
            return json_response({'error': 'Жанр обязателен'}, 400)

        try:
            genre = Genre.objects.get(pk=genre_id)
        except Genre.DoesNotExist:
            return json_response({'error': 'Жанр не найден'}, 404)

        poster_path = ''
        trailer_path = ''

        if 'poster' in request.FILES:
            poster = request.FILES['poster']
            saved = default_storage.save(f'posters/{poster.name}', poster)
            poster_path = saved

        if 'trailer' in request.FILES:
            trailer = request.FILES['trailer']
            saved = default_storage.save(f'trailers/{trailer.name}', trailer)
            trailer_path = saved

        movie = Movie.objects.create(
            title=title,
            description=description,
            release_year=int(release_year),
            genre=genre,
            poster_path=poster_path,
            trailer_path=trailer_path,
        )
        return json_response(movie_to_dict(movie), 201)

    return json_response({'error': 'Method not allowed'}, 405)


@csrf_exempt
@require_auth
def movie_detail(request, pk):
    try:
        movie = Movie.objects.select_related('genre').get(pk=pk)
    except Movie.DoesNotExist:
        return json_response({'error': 'Фильм не найден'}, 404)

    if request.method == 'GET':
        return json_response(movie_to_dict(movie))

    # PUT для multipart приходит как POST (браузер не поддерживает PUT + multipart)
    # PUT для JSON приходит как PUT
    if request.method in ('POST', 'PUT', 'PATCH'):
        title = request.POST.get('title', movie.title).strip()
        description = request.POST.get('description', movie.description).strip()
        release_year = request.POST.get('release_year', str(movie.release_year)).strip()
        genre_id = request.POST.get('genre_id', str(movie.genre_id)).strip()

        if not title:
            return json_response({'error': 'Название обязательно'}, 400)
        if not release_year or not release_year.lstrip('-').isdigit():
            return json_response({'error': 'Год выпуска должен быть числом'}, 400)

        try:
            genre = Genre.objects.get(pk=genre_id)
        except Genre.DoesNotExist:
            return json_response({'error': 'Жанр не найден'}, 404)

        if 'poster' in request.FILES:
            delete_media_file(movie.poster_path)
            poster = request.FILES['poster']
            saved = default_storage.save(f'posters/{poster.name}', poster)
            movie.poster_path = saved

        if 'trailer' in request.FILES:
            delete_media_file(movie.trailer_path)
            trailer = request.FILES['trailer']
            saved = default_storage.save(f'trailers/{trailer.name}', trailer)
            movie.trailer_path = saved

        movie.title = title
        movie.description = description
        movie.release_year = int(release_year)
        movie.genre = genre
        movie.save()
        return json_response(movie_to_dict(movie))

    if request.method == 'DELETE':
        delete_media_file(movie.poster_path)
        delete_media_file(movie.trailer_path)
        movie.delete()
        return json_response({'message': 'Удалено'})

    return json_response({'error': 'Method not allowed'}, 405)

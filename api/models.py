from django.db import models


class User(models.Model):
    username = models.CharField(max_length=150, unique=True)
    password_hash = models.CharField(max_length=255)

    class Meta:
        db_table = 'users'


class Genre(models.Model):
    name = models.CharField(max_length=100, unique=True)
    description = models.TextField(blank=True, default='')

    class Meta:
        db_table = 'genres'


class Movie(models.Model):
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True, default='')
    release_year = models.IntegerField()
    genre = models.ForeignKey(Genre, on_delete=models.PROTECT, related_name='movies')
    poster_path = models.CharField(max_length=500, blank=True, default='')
    trailer_path = models.CharField(max_length=500, blank=True, default='')

    class Meta:
        db_table = 'movies'

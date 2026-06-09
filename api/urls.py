from django.urls import path
from . import views

urlpatterns = [
    path('login/', views.login_view),
    path('logout/', views.logout_view),
    path('check-auth/', views.check_auth),
    path('genres/', views.genres_list),
    path('genres/<int:pk>/', views.genre_detail),
    path('movies/', views.movies_list),
    path('movies/<int:pk>/', views.movie_detail),
]

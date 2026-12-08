from django.urls import path

from . import views
from .api_views import ClientListAPIView
from .api_views import LeadCreateAPIView

urlpatterns = [
    path('', views.client_list, name='client-list'),
    path('api/leads/', LeadCreateAPIView.as_view(), name='api-lead-create'),
    path('api/clients/', ClientListAPIView.as_view(), name='api-client-list'),
    path('<int:client_id>/', views.client_detail, name='client-detail'),
    path('<int:client_id>/status/', views.update_client_status, name='update-client-status'),
    path('<int:client_id>/balance-operation/', views.create_balance_operation, name='create-balance-operation'),
]

"""Testes de regressao do RBAC (app/auth/rbac.py).

Regressao: perfil ausente no SQLite nao deve negar permissoes do operador
porque RoleSettingsSchema define as flags habilitadas por padrao.
"""

import pytest
from fastapi import HTTPException

from app.auth import rbac


operator = {"username": "op", "groups": ["Account Operators"]}
admin = {"username": "adm", "groups": ["Domain Admins"]}
regular = {"username": "user", "groups": ["Domain Users"]}


def patch_db(monkeypatch, saved_settings):
    monkeypatch.setattr(rbac, "get_role_settings", lambda role: dict(saved_settings))


def test_operator_without_profile_can_manage_users(monkeypatch):
    patch_db(monkeypatch, {})
    assert rbac.can_manage_users(operator) is True


def test_operator_without_profile_require_permission_passes(monkeypatch):
    patch_db(monkeypatch, {})
    checker = rbac.require_permission("manage_users")
    assert checker(operator) == operator


def test_operator_partial_profile_merges_with_defaults(monkeypatch):
    patch_db(monkeypatch, {"can_manage_groups": False})
    assert rbac.can_manage_users(operator) is True
    assert rbac.can_manage_groups(operator) is False


def test_operator_explicit_deny_is_enforced(monkeypatch):
    patch_db(monkeypatch, {"can_manage_users": False})
    checker = rbac.require_permission("manage_users")
    with pytest.raises(HTTPException) as exc:
        checker(operator)
    assert exc.value.status_code == 403


def test_admin_bypasses_operator_settings(monkeypatch):
    patch_db(monkeypatch, {"can_manage_users": False})
    checker = rbac.require_permission("manage_users")
    assert checker(admin) == admin


def test_regular_user_denied(monkeypatch):
    patch_db(monkeypatch, {})
    checker = rbac.require_permission("manage_users")
    with pytest.raises(HTTPException) as exc:
        checker(regular)
    assert exc.value.status_code == 403


def test_unknown_permission_rejected(monkeypatch):
    patch_db(monkeypatch, {})
    checker = rbac.require_permission("manage_nothing")
    with pytest.raises(HTTPException) as exc:
        checker(operator)
    assert exc.value.status_code == 403


def test_operator_defaults_all_permissions(monkeypatch):
    patch_db(monkeypatch, {})
    assert rbac.can_manage_groups(operator) is True
    assert rbac.can_manage_shares(operator) is True
    assert rbac.can_view_dns(operator) is True

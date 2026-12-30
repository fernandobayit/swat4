import sqlite3
import unittest
from unittest.mock import patch

from app import database


class RolePersistenceTests(unittest.TestCase):
    def test_write_and_update(self):
        conn = sqlite3.connect(':memory:')
        self.addCleanup(conn.close)
        conn.execute('CREATE TABLE role_settings (role_name TEXT PRIMARY KEY, settings TEXT NOT NULL)')
        with patch.object(database.sqlite3, 'connect') as connect:
            connect.return_value.__enter__.return_value = conn
            connect.return_value.execute.side_effect = conn.execute
            for value in (True, False):
                profile = {'can_manage_users': value}
                database.set_role_settings('Account Operators', profile)
                stored = conn.execute('SELECT settings FROM role_settings').fetchone()[0]
                self.assertEqual(database.json.loads(stored), profile)

    def test_open_error_propagates(self):
        with patch.object(database.sqlite3, 'connect', side_effect=sqlite3.OperationalError('read-only')):
            with self.assertRaises(sqlite3.OperationalError):
                database.set_role_settings('Domain Admins', {})

    def test_commit_error_propagates_and_closes(self):
        with patch.object(database.sqlite3, 'connect') as connect:
            connect.return_value.__exit__.side_effect = sqlite3.OperationalError('disk full')
            with self.assertRaises(sqlite3.OperationalError):
                database.set_role_settings('Domain Admins', {})
            connect.return_value.close.assert_called_once()

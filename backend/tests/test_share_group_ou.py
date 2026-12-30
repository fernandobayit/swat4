import sys
import unittest
from unittest.mock import Mock, patch

from app.services import share_service


class ShareGroupOuTests(unittest.TestCase):
    def setUp(self):
        self.samba = Mock()
        self.enterContext(patch.dict(sys.modules, {'app.services.samba_tool': self.samba}))
        self.profile = self.enterContext(patch('app.database.get_role_settings'))
        self.enterContext(patch('app.database.list_share_folders', return_value=[]))
        self.enterContext(patch('app.database.add_share_folder_row'))
        self.enterContext(patch('os.makedirs'))
        self.enterContext(patch('time.sleep'))
        for name in ('get_share', '_reload_samba', '_apply_sddl', '_create_folder_smb'):
            self.enterContext(patch.object(share_service, name))

    def check_target(self, profile, expected):
        self.profile.return_value = profile
        share_service.add_share_folder('Dados', 'Fiscal', 'op')
        self.profile.assert_called_once_with('Domain Admins')
        self.assertEqual([(c.args[0], c.args[2], c.args[3]) for c in self.samba.create_group.call_args_list], [
            ('Acesso Escrita Fiscal', expected, 'Security'),
            ('Acesso Leitura Fiscal', expected, 'Security'),
        ])

    def test_nested_ou_independent_from_users(self):
        dn = 'OU=Pastas,OU=Grupos,DC=example,DC=org'
        self.check_target({'default_create_ou': 'OU=Pessoas', 'default_share_group_ou': dn}, dn)

    def test_legacy_profile(self):
        self.check_target({'default_create_ou': 'OU=Pessoas'}, '')

    def test_clear_selection(self):
        self.check_target({'default_share_group_ou': ''}, '')

    def test_invalid_target_stops_before_smb(self):
        self.profile.return_value = {'default_share_group_ou': 'OU=Missing'}
        self.samba.create_group.side_effect = RuntimeError('missing OU')
        with self.assertRaisesRegex(RuntimeError, 'missing OU'):
            share_service.add_share_folder('Dados', 'Fiscal', 'op')
        share_service._create_folder_smb.assert_not_called()

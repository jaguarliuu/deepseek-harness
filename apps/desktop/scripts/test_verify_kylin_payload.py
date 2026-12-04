"""Exercise Kylin ABI rejection and extracted-payload inspection without Linux tools."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from verify_kylin_payload import verify_directory, verify_versions


class KylinPayloadTests(unittest.TestCase):
    def test_accepts_supported_symbol_versions(self):
        self.assertEqual(verify_versions(
            'Version needs section\n Name: GLIBC_2.9\n Name: GLIBC_2.31\n Name: GLIBC_2.9'
        ), ['GLIBC_2.31', 'GLIBC_2.9'])

    def test_rejects_newer_versions(self):
        for version in ['2.32', '2.31.1', '2.100', '3.0']:
            with self.subTest(version=version), self.assertRaisesRegex(ValueError, 'exceeding'):
                verify_versions('Version needs section\n Name: GLIBC_' + version)

    def test_rejects_private_or_abi_tags(self):
        for tag in ['PRIVATE', 'ABI_DT_RELR']:
            with self.subTest(tag=tag), self.assertRaisesRegex(ValueError, 'unsupported'):
                verify_versions('Version needs section\n Name: GLIBC_' + tag)

    def test_exported_versions_do_not_constrain_the_host(self):
        self.assertEqual(verify_versions(
            'Version definition section\n Name: GLIBC_2.40\n'
            'Version needs section\n Name: GLIBC_2.28'
        ), ['GLIBC_2.28'])

    def test_rejects_empty_payload(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(ValueError, 'no ELF'):
                verify_directory(Path(directory))

    def test_checks_extensionless_elf_and_rejects_other_architectures(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            executable = root / 'zhiwei-xiaoc'
            header = bytearray(20)
            header[:6] = b'\x7fELF\x02\x01'
            header[18:20] = (62).to_bytes(2, 'little')
            executable.write_bytes(header)
            with patch('verify_kylin_payload.subprocess.check_output', return_value='Version needs section\n Name: GLIBC_2.31') as readelf:
                report = verify_directory(root)
                self.assertEqual(report['elf_files'], [{'file': 'zhiwei-xiaoc', 'required_glibc': ['GLIBC_2.31']}])
                self.assertEqual(readelf.call_args[0][0], ['readelf', '--version-info', str(executable)])
            header[18:20] = (183).to_bytes(2, 'little')
            executable.write_bytes(header)
            with self.assertRaisesRegex(ValueError, 'x86_64'):
                verify_directory(root)


if __name__ == '__main__':
    unittest.main()

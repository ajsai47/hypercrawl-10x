"""Optional proxy onboarding. Uses a temporary home and no network."""
from pathlib import Path
import os
import pty
import select
import subprocess
import tempfile
import termios
import time
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/setup-iproyal.sh"


class Onboarding(unittest.TestCase):
    def setUp(self):
        home = tempfile.TemporaryDirectory()
        self.addCleanup(home.cleanup)
        self.env = {"PATH": os.environ["PATH"], "HOME": home.name}
        self.path = Path(home.name) / ".config/hypercrawl/iproyal.env"

    def test_default_is_skip(self):
        subprocess.run(["bash", SCRIPT], input=b"\n", capture_output=True, env=self.env,
                       timeout=5, check=True)
        self.assertFalse(self.path.exists())

    def provision(self, value):
        master, slave = pty.openpty()
        try:
            process = subprocess.Popen(["bash", SCRIPT], stdin=slave, stdout=subprocess.PIPE,
                                  stderr=subprocess.STDOUT, env=self.env)
            try:
                os.write(master, b"y\n")
                output = b""
                while b"(hidden)" not in output:
                    self.assertTrue(select.select([process.stdout], [], [], 5)[0])
                    chunk = os.read(process.stdout.fileno(), 1024)
                    self.assertTrue(chunk)
                    output += chunk
                for _ in range(100):
                    if not termios.tcgetattr(slave)[3] & termios.ECHO:
                        break
                    time.sleep(0.01)
                else:
                    self.fail("Terminal echo stayed enabled")
                os.write(master, value + b"\n")
                output += process.communicate(timeout=5)[0]
                self.assertNotIn(value, output)
                return process.returncode
            finally:
                if process.poll() is None:
                    process.kill()
                process.wait()
                process.stdout.close()
        finally:
            os.close(master)
            os.close(slave)

    def test_opt_in_and_no_overwrite(self):
        value = b"https://test:dummy%23value@proxy.invalid:8888"
        self.assertEqual(0, self.provision(value))
        self.assertEqual(self.path.stat().st_mode & 0o777, 0o600)
        original = self.path.read_bytes()
        self.assertIn(b"HYPERCRAWL_METERED_PROXY_HOSTS=proxy.invalid\n", original)
        self.assertIn(b"HYPERCRAWL_PROTECTED_PROXY=" + value, original)
        self.assertNotEqual(0, self.provision(b"https://a:b@other.invalid:8888"))
        self.assertEqual(original, self.path.read_bytes())

    def test_invalid_input_is_not_saved(self):
        self.assertNotEqual(0, self.provision(b"invalid://user:dummy@example.invalid"))
        self.assertFalse(self.path.exists())

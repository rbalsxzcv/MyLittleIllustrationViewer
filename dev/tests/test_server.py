"""서버 켜기: 이미 켜져 있으면 겹쳐 켜지 않음"""
import socket
import unittest

from .base import DEV  # noqa: F401  (경로 준비)

import server


class PortTest(unittest.TestCase):
    def test_busy_port_is_found(self):
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
            s.listen()
            self.assertTrue(server.port_in_use(port))
        self.assertFalse(server.port_in_use(port))

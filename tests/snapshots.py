"""Field-level diagnostics for the match and cup release comparisons."""

import unittest


class SnapshotTestCase(unittest.TestCase):
    def assert_snapshot(self, expected, actual, path):
        """Stop at the first differing field, even in a long event stream."""
        self.assertIs(type(actual), type(expected), path)
        if isinstance(expected, dict):
            self.assertEqual(expected.keys(), actual.keys(), path)
            for key, value in expected.items():
                self.assert_snapshot(value, actual[key], f"{path}.{key}")
        elif isinstance(expected, list):
            for index, (left, right) in enumerate(zip(expected, actual)):
                self.assert_snapshot(left, right, f"{path}[{index}]")
            self.assertEqual(len(expected), len(actual), f"{path} length")
        else:
            self.assertEqual(expected, actual, path)

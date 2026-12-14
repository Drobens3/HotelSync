#!/usr/bin/env python3
"""Deterministic tax in integer minor units: basis points, half-up rounding per line (no floats)."""
import unittest
def tax_minor(amount_minor: int, rate_bps: int) -> int:
    if amount_minor < 0 or rate_bps < 0: raise ValueError("non-negative only; refunds post reversing entries")
    return (amount_minor * rate_bps + 5000) // 10000
class TaxTests(unittest.TestCase):
    def test_room_night(self): self.assertEqual(tax_minor(18900, 1200), 2268)        # $189.00 @ 12% = $22.68
    def test_half_up(self): self.assertEqual(tax_minor(1, 5000), 1)                   # 0.5 cent -> 1 cent
    def test_round_down(self): self.assertEqual(tax_minor(1049, 1000), 105)          # 104.9 -> 105
    def test_exact_half(self): self.assertEqual(tax_minor(1045, 1000), 105)          # 104.5 -> 105 (half-up)
    def test_float_trap(self):
        self.assertNotEqual(round(10.45 * 0.10 * 100), tax_minor(1045, 1000) - 0)  # float math gives 104 here
    def test_sum_of_lines(self): self.assertEqual(sum(tax_minor(a, 1200) for a in (18900, 18900, 2500)), 2268 * 2 + 300)
    def test_negative_rejected(self): self.assertRaises(ValueError, tax_minor, -100, 1200)
if __name__ == "__main__": unittest.main(verbosity=2)

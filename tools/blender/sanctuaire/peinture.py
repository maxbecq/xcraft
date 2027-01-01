"""What the ruins' builders share: the paint as the game must be given it."""
import numpy as np

EXPOSURE = 1.08
def as_lit(seen):
    """The colours to paint for the game to show `seen`: its last passes undone (render/ink.ts's richer colours, then three's
    ACES curve at the planet's exposure, render/biome.ts). The board was drawn over the game's own picture, those passes in it."""
    a = np.array([[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]])
    b = np.array([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]])
    lin = np.where(seen <= 0.04045, seen / 12.92, ((seen + 0.055) / 1.055) ** 2.4).astype(np.float64)
    y = np.clip(lin @ np.linalg.inv(b).T, 0, 0.95)
    p, q = 1 - 0.983729 * y, 0.0245786 - 0.432951 * y  # the curve's quadratic, its positive root
    c = ((-q + np.sqrt(q * q + 4 * p * (0.000090537 + 0.238081 * y))) / (2 * p)) @ np.linalg.inv(a).T * 0.6 / EXPOSURE
    l = (c @ np.array([0.299, 0.587, 0.114]))[:, None]
    c = np.clip(l + (c - l) / 1.22, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)

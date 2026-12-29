"""Interactive network graphs for Jupyter that stay put when your data changes."""

from importlib.metadata import PackageNotFoundError, version

from . import layouts, styles
from ._positions import Positions
from ._widget import Graph

try:
    __version__ = version("graphspotlight")
except PackageNotFoundError:  # Imported from a checkout without an install.
    __version__ = "0.0.0"

__all__ = ["Graph", "Positions", "__version__", "layouts", "styles"]

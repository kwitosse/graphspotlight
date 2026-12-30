"""Interactive network graphs for Jupyter that stay put when your data changes."""

from importlib.metadata import PackageNotFoundError, version

from . import layouts, styles
from ._diagram import from_dot, from_mermaid
from ._map import GraphMap
from ._positions import Positions
from ._space import Graph3D
from ._widget import Graph

try:
    __version__ = version("graphspotlight")
except PackageNotFoundError:  # Imported from a checkout without an install.
    __version__ = "0.0.0"

__all__ = ["Graph", "Graph3D", "GraphMap", "Positions", "__version__", "from_dot", "from_mermaid", "layouts", "styles"]

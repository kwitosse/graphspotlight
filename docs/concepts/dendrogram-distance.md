# Read a dendrogram distance cut

Use a distance axis when the task is to identify which services group
together below a known distance. The <a href="../../storybook/?path=/story/dendrogram-distance--read-the-distance-cut" target="_self">distance-cut Storybook recipe</a>
takes three supplied merges. It identifies the group containing a selected
service and shows every group in a native list.

## Distance convention

For a single-linkage dendrogram, the coordinate of a join is the distance
at which its two child groups first merge. The other axis orders the leaves.
Swapping the children of a join changes their display order while preserving
its membership and distance. A cut at distance 3 in this recipe includes
a join at exactly 3. The fixture uses finite monotone heights in synthetic
profile units. Some clustering methods can produce inversions, which need
a separate display policy. [SciPy dendrogram convention](https://docs.scipy.org/doc/scipy/reference/generated/scipy.cluster.hierarchy.dendrogram.html)
· [R hierarchical clustering](https://search.r-project.org/R/refmans/stats/html/hclust.html)

The four synthetic profile values are 0, 2, 9, and 14, in leaf order A–D.
For points on a line, single linkage joins neighboring groups across the
smallest remaining gap. That gives A–B at 2, C–D at 5, and the two groups
at 7. At a cut of 3 the groups are A–B, C, and D. The same tree topology
from values 0, 5, 12, and 14 gives A, B, and C–D at the same cut. The witness
test verifies that the SDK's rank-based tree places both topologies identically.

## Evidence in GraphSpotlight

| Existing path                                                         | What its tests establish                                                                                                                                                                                                                                   | Decision for this issue                                                                                                                                                                                    |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Structural layouts, Layout Workbench, and Team Tree Perspective       | Tree positions use depth, measured size and sibling intervals. Rerooting changes the origin for counting links while preserving source IDs, selection and reporting arrows.                                                                                | Use the separate distance-cut recipe for supplied merge distances.                                                                                                                                         |
| Canvas 2D viewport and portable visuals                               | Translation and zoom map the world plane to pixels. Spatial presets supply a separate projection contract.                                                                                                                                                 | Defer isometric bars until a concrete comparison requires them. A pilot would need a reversible ground-plane pick, overlap ordering, labels, a native value list and export at the same scale.             |
| Spatial Survey, saved camera bookmarks, and the physical-height pilot | Spatial projects XYZ into the canvas and picks overlapping nodes in depth order. The physical-height pilot compares a labeled side elevation and list with an interactive spatial view. Its browser checks cover search, picking and recording the result. | Keep guided 2D rotation deferred until there is a task involving occlusion or orientation that the fixed elevation and list leave unresolved. The Spatial tests establish behavior for their own renderer. |

The recipe uses normal graph records, six orthogonal routes through the
public layout-result contract and the existing Canvas renderer. Canvas
pointer selection and the native service picker share original leaf IDs.
The native range control supports the arrow keys, and the selected service
stays selected as its group changes. The diagram SVG includes the same
distance axis, current cut, branch paths and leaf labels. The native controls
and group list remain on the page. The export maps the same world
coordinates to its viewport using an SVG transform. [SVG coordinate
systems and transformations](https://www.w3.org/TR/SVG/latest/coords.html)

This is a visual inspection recipe for one synthetic fixture. The host
supplies the clustering and the meaning of its distance. A pilot with a real
distance and a recurring cut question would establish whether the axis helps
users answer accurately compared with a table. Refs #221.

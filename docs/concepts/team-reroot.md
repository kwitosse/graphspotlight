# Change the viewing root of a team tree

View a team tree from a different root without changing the reporting links. The
recipe uses a fixed graph of four teams.

In the <a href="/storybook/?path=/story/team-reroot--change-team-perspective" target="_self">team tree recipe</a>, select Platform and open the view from Runtime.
Runtime moves to the top of the tree and becomes the diamond. Platform stays
selected, and the arrow from Platform to Runtime now points upward. The
reporting links and their IDs are the same in both views.

The host starts from a fixed synthetic graph of four teams. It runs the
existing strict tree layout with undirected traversal and gives the layout
one temporary root. The engine applies the returned positions in one update
and fits the current Canvas. Source edge records still point from the
manager to the reporting team. The table keeps its stable team order,
displays the current distance from the viewing root, and offers native
selection alongside Canvas picking.

On a keyboard, use the native team selector to change the viewing root and
the team buttons to select a node. On touch, those same controls accompany the
Canvas. Changing the viewing root keeps the selected ID and focus on the
control that made the change.

For a small reversible trial, select Platform, switch from Operations to
Runtime, and answer two questions. Which team manages Runtime? How far is
Services from the viewing root? The answers are Platform and three links.
Switch back to Operations and check the original arrangement and the Platform
selection. The browser check exercises the synthetic trial. A user pilot
would check whether people distinguish the viewing root from the manager.

This is one #219 showcase decision for a connected synthetic reporting tree.
Real organization records, multi-manager relationships, persistence and the
other showcase proposals have separate acceptance needs.

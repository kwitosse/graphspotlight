# Compare transport cost and capacity

<a href="/storybook/?path=/story/min-cost-transport--plan-shipment" target="_self">Plan the lowest-cost shipment</a>. North supplies four units and South supplies three. East needs three and West needs four. Shipments can go directly or through the Hub, which must send on everything it receives. **Solve shipment** allocates whole units. The native table keeps the capacity, price and shipped units of every original lane available by keyboard.

| Network           | Cost run                                                            | Capacity-only benchmark                          |
| ----------------- | ------------------------------------------------------------------- | ------------------------------------------------ |
| Standard routes   | Seven units for €26.50                                              | Seven units for €37.00                           |
| Restricted hub    | Seven units for €33.50                                              | Seven units for €37.00                           |
| Infeasible lanes  | Four of seven units can be routed, so the order cannot be fulfilled | Maximum flow and minimum cut are both four units |
| Unbalanced orders | Seven units of supply and eight of demand, rejected before search   | The capacity-only flow can route seven units     |

In the standard case North sends three units through Hub to West and one directly to West. South supplies all three East units. The cheapest individual route is North → Hub → East at €2.00 per unit. Keeping it busy consumes the hub capacity West needs, so the residual search undoes that assignment to reach the cheaper overall plan. **Compare maximum flow** uses the public `maximumFlow` function with synthetic source/sink connections and reports its `minimumCut`. The €37.00 figure prices the returned capacity-only allocation on the same lanes.

## Objective and stopping rules

The objective sums shipped units times unit price on each directed lane. Every original node must have net outgoing units equal to its signed balance, and each lane has a capacity. Prices are integer euro cents. The host augments along shortest residual paths and can undo shipments through reverse arcs. The public maximum-flow calculation separately establishes a throughput ceiling. See the [minimum-cost network flow formulation](https://mat.tepper.cmu.edu/classes/networks/node8.html).

- **Optimal** returns the complete plan, including zero-unit lanes with original IDs, and its total cost.
- **Infeasible** distinguishes mismatched totals from a balanced network whose capacity cannot satisfy every order. With a capacity failure, the exhausted residual search gives the maximum number of units that could be routed.
- **Work limit reached** leaves feasibility unresolved. The 100-scan example stops after one augmentation. Neither the in-progress allocation nor its cost is offered as a plan, and changing the scenario or limit clears the prior results for that run.

The prototype accepts up to 12 original nodes, 32 directed lanes and 24 total units on either side. Capacities, balances and prices are integers, unit prices are between 0 and 10,000 cents, and original self-loops are excluded. Parallel lanes retain distinct IDs. With at most 24 augmentations, 13 relaxation passes per augmentation and 88 residual arcs per pass, the full 30,000-scan budget covers the bounded model. Each solve is an explicit button action. The drawing consumes its completed result.

## Pilot decision

Keep this as an executable host recipe until a real workflow supplies lane counts, units, price terms and latency requirements. Copy the story’s TypeScript example and mount `<MinCostTransport />` in a React application with the public Analytics, Core, Engine and Renderer packages. The prototype covers a single shipment type and linear per-unit prices. Fractional quantities, cost credits, minimum purchases, multiple commodities and larger interactive workloads need separate semantics and evidence before a solver or API is adopted.

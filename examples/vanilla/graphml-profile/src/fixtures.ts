export const legacyFixture = `<?xml version="1.0" encoding="UTF-8"?>
<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <key id="gs_tpl_version" for="graph" attr.type="int"/>
  <key id="gs_tpl_title" for="node" attr.type="string"/>
  <key id="gs_tpl_width_px" for="node" attr.type="int"><default>80</default></key>
  <key id="gs_tpl_height_px" for="node" attr.type="int"><default>32</default></key>
  <key id="gs_tpl_node_fill" for="node" attr.type="string"/>
  <key id="gs_tpl_edge_label" for="edge" attr.type="string"/>
  <key id="gs_tpl_edge_stroke" for="edge" attr.type="string"/>
  <key id="gs_tpl_edge_width" for="edge" attr.type="double"/>
  <key id="inventory" for="all" attr.type="long"><default>9223372036854775807</default></key>
  <graph id="template" edgedefault="directed">
    <data key="gs_tpl_version">1</data>
    <node id="001">
      <data key="gs_tpl_title">Gate &amp; relay</data>
      <data key="gs_tpl_width_px">90</data>
      <data key="gs_tpl_node_fill">#176784</data>
    </node>
    <node id="002"><data key="gs_tpl_title">Queue</data></node>
    <node id="003"><data key="gs_tpl_title">Archive</data></node>
    <edge id="001" source="001" target="002">
      <data key="gs_tpl_edge_label">Depends on</data>
      <data key="gs_tpl_edge_stroke">#223344</data>
      <data key="gs_tpl_edge_width">1.5</data>
    </edge>
    <edge id="parallel" source="001" target="002"/>
    <edge id="peer" source="002" target="003" directed="false"/>
    <edge id="loop" source="003" target="003"/>
  </graph>
</graphml>`

export const nestedFixture = [
  [
    ['region', null, ['001']],
    ['relays', 'region', ['002']],
    ['archive', null, ['003']]
  ],
  [
    ['001', 'out'],
    ['002', 'in'],
    ['003', 'out'],
    ['003', 'in']
  ],
  [
    ['001', 'out', 'in'],
    ['parallel', 'out', null],
    ['loop', 'out', 'in']
  ]
] as const

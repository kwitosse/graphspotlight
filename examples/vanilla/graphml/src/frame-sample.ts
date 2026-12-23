/** Which course to take before which. */
export const frameSample = `<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <key id="name" for="node" attr.name="name" attr.type="string"/>
  <graph id="courses" edgedefault="directed">
    <node id="algebra"><data key="name">Algebra</data></node>
    <node id="programming"><data key="name">Programming</data></node>
    <node id="calculus"><data key="name">Calculus</data></node>
    <node id="statistics"><data key="name">Statistics</data></node>
    <node id="databases"><data key="name">Databases</data></node>
    <node id="physics"><data key="name">Physics</data></node>
    <node id="learning"><data key="name">Machine learning</data></node>
    <node id="robotics"><data key="name">Robotics</data></node>
    <edge id="1" source="algebra" target="calculus"/>
    <edge id="2" source="algebra" target="statistics"/>
    <edge id="3" source="programming" target="databases"/>
    <edge id="4" source="calculus" target="physics"/>
    <edge id="5" source="calculus" target="learning"/>
    <edge id="6" source="statistics" target="learning"/>
    <edge id="7" source="programming" target="learning"/>
    <edge id="8" source="physics" target="robotics"/>
    <edge id="9" source="programming" target="robotics"/>
  </graph>
</graphml>`

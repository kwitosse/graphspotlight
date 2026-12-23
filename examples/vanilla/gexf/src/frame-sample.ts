/** Ingredients that go well together. */
export const frameSample = `<gexf xmlns="http://gexf.net/1.3" version="1.3">
  <graph defaultedgetype="undirected">
    <nodes>
      <node id="tomato" label="Tomato"/>
      <node id="basil" label="Basil"/>
      <node id="garlic" label="Garlic"/>
      <node id="mozzarella" label="Mozzarella"/>
      <node id="mushroom" label="Mushroom"/>
      <node id="thyme" label="Thyme"/>
      <node id="lemon" label="Lemon"/>
      <node id="fish" label="Fish"/>
      <node id="dill" label="Dill"/>
      <node id="olive" label="Olive"/>
    </nodes>
    <edges>
      <edge id="1" source="tomato" target="basil"/>
      <edge id="2" source="tomato" target="garlic"/>
      <edge id="3" source="basil" target="garlic"/>
      <edge id="4" source="tomato" target="mozzarella"/>
      <edge id="5" source="basil" target="mozzarella"/>
      <edge id="6" source="garlic" target="mushroom"/>
      <edge id="7" source="mushroom" target="thyme"/>
      <edge id="8" source="thyme" target="lemon"/>
      <edge id="9" source="lemon" target="fish"/>
      <edge id="10" source="fish" target="dill"/>
      <edge id="11" source="lemon" target="dill"/>
      <edge id="12" source="garlic" target="thyme"/>
      <edge id="13" source="tomato" target="olive"/>
    </edges>
  </graph>
</gexf>`

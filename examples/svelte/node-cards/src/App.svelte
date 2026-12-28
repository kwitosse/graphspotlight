<script lang="ts">
  import { columnRow, followRow, Graph, graph, GraphRow, layout, type SelectedRow, type TableNode } from './tables'

  let closed = $state<Record<string, boolean>>({})
  let selectedRow = $state.raw<SelectedRow>(null)
  let path = $state('None')
</script>

<h1>Your own components as nodes in Svelte</h1>

<div class="graph">
  <Graph
    ariaLabel="Tables"
    {graph}
    {layout}
    {selectedRow}
    {...followRow((row, next) => {
      selectedRow = row
      path = next
    })}
  >
    {#snippet node({ id, data, selected }: TableNode)}
      <div class={['table', { selected }]}>
        <header>
          {id}
          <button
            type="button"
            aria-expanded={!closed[id]}
            aria-label="Columns of {id}"
            onclick={() => (closed[id] = !closed[id])}
          >{closed[id] ? '+' : '−'}</button>
        </header>
        <!-- The lines of a closed table end at its border. -->
        {#if !closed[id]}
          {#each data?.columns ?? [] as column (column)}
            <GraphRow {...columnRow(String(id), column)}>{column}</GraphRow>
          {/each}
        {/if}
      </div>
    {/snippet}
  </Graph>
</div>
<output aria-label="Column path">{path}</output>

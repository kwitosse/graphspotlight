# Graph templates

Finished React views to copy into an app. Each folder is one template:

- `<id>.tsx` is the component. It imports only the published packages and its own CSS.
- `<id>.css` styles everything outside the drawing. Class names start with the template ID.
- `<id>-data.ts` is invented sample data.
- `demo.tsx` shows the shortest way to use the component.
- `previews/` has a light and a dark picture of every template for cards that link here.

`templates.json` holds the order and the texts of the page. The build also writes one file per
template to `r/<id>.json`, so that `npx shadcn@latest add <address>` can install it, and the list
of all templates to `r/registry.json`, which the shadcn directory needs.

## Run

```sh
pnpm build
pnpm exec vite examples/templates --config examples/templates/vite.config.ts
```

## Rules for a template

`org-chart` is the model.

- It takes plain records from the app, `theme` and callbacks, never a finished graph object.
- Text, colors and sizes that people will want to change stand at the top of the component.
- It fills its parent, works in light and dark, on a phone and with the keyboard.
- One main interaction, explained by one short line in the view. At most two extra controls.
- Missing or wrong references in the data are ignored instead of breaking the view.
- No text smaller than 12 px, no color as the only sign of a state.

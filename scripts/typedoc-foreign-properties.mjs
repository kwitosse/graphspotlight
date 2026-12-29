import { Converter, ReflectionKind } from 'typedoc'

/**
 * Leaves out properties that an interface takes over from another package, such
 * as every attribute of an HTML element. They filled pages of up to 900 KB.
 */
export function isForeign(context, reflection) {
  if (
    !reflection.kindOf([ReflectionKind.Property, ReflectionKind.Method]) ||
    !reflection.parent?.kindOf(ReflectionKind.Interface)
  )
    return false
  const declarations =
    context.getSymbolFromReflection(reflection)?.declarations ?? []
  return (
    declarations.length > 0 &&
    declarations.every((declaration) =>
      declaration.getSourceFile().fileName.includes('/node_modules/')
    )
  )
}

export function load(app) {
  const foreign = new Set()
  app.converter.on(Converter.EVENT_BEGIN, () => foreign.clear())
  app.converter.on(
    Converter.EVENT_CREATE_DECLARATION,
    (context, reflection) => {
      if (isForeign(context, reflection)) foreign.add(reflection)
    }
  )
  app.converter.on(Converter.EVENT_RESOLVE_BEGIN, (context) => {
    for (const reflection of foreign)
      context.project.removeReflection(reflection)
  })
}

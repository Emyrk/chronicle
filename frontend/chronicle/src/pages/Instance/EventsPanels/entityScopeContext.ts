import { createContext, useContext } from "react";
import { EMPTY_ENTITY_SCOPE, type EntityScope } from "./entityScope";

/** The current sidebar selection, for filter editors that describe "Follow selection". */
export const EntityScopeContext = createContext<EntityScope>(EMPTY_ENTITY_SCOPE);

export function useEntityScope(): EntityScope {
  return useContext(EntityScopeContext);
}

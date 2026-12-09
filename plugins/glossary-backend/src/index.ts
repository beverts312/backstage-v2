export { glossaryPlugin as default } from './plugin';
export {
  createGlossaryTermConditionalDecision,
  glossaryTermConditions,
  glossaryTermPermissionResourceRef,
  glossaryTermRules,
  isTermOwner,
} from './permissions';
export type { GlossaryTermAccess, GlossaryTermFilter } from './permissions';

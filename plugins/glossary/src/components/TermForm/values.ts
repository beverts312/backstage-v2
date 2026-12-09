import { GlossaryTerm } from '@beverts312/backstage-plugin-glossary-common';
import { TermFormValues } from './TermForm';

/** The form's starting values for an existing term. */
export function valuesFromTerm(term: GlossaryTerm): TermFormValues {
  return {
    name: term.name,
    definition: term.definition,
    aliases: term.aliases.map(({ alias, kind }) => ({ alias, kind })),
    relatedTerms: term.relatedTerms,
    ownerRef: term.ownerRef,
    comment: '',
  };
}

/** The form's starting values for a new term, owned by `ownerRef`. */
export function emptyValues(ownerRef = ''): TermFormValues {
  return {
    name: '',
    definition: '',
    aliases: [],
    relatedTerms: [],
    ownerRef,
    comment: '',
  };
}

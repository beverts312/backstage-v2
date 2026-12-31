import { Entity } from '@backstage/catalog-model';
import { Checkbox, Flex, Text, TextField } from '@backstage/ui';
import {
  isSearchableUsername,
  MAX_SEARCH_USERNAMES,
} from '@beverts312/backstage-plugin-contacts-common';
import { useState } from 'react';
import { suggestUsernames } from '../../suggestUsernames';

/** What is wrong with the usernames, if something is. */
function problemOf(usernames: string[]) {
  if (usernames.length === 0) {
    return 'Choose or type at least one username';
  }
  if (usernames.length > MAX_SEARCH_USERNAMES) {
    return `Choose at most ${MAX_SEARCH_USERNAMES} usernames`;
  }
  return usernames.every(isSearchableUsername)
    ? undefined
    : 'Usernames may only have letters, digits, _, . and -, without @';
}

/** Asks which usernames to search for. */
export function UsernamesForm(props: {
  id: string;
  entity: Entity;
  onSubmit: (usernames: string[]) => void;
}) {
  const [{ known, others, guesses }] = useState(() =>
    suggestUsernames(props.entity),
  );
  const [chosen, setChosen] = useState(known.slice(0, MAX_SEARCH_USERNAMES));
  const [typed, setTyped] = useState('');
  const [isChecked, setIsChecked] = useState(false);
  const usernames = [
    ...new Set([
      ...chosen,
      ...typed
        .split(',')
        .map(name => name.trim())
        .filter(Boolean),
    ]),
  ];
  const problem = problemOf(usernames);
  const suggestions = [
    { title: 'Suggested', names: [...known, ...others] },
    { title: 'Guesses from their name', names: guesses },
  ].filter(({ names }) => names.length > 0);
  return (
    <form
      id={props.id}
      onSubmit={event => {
        event.preventDefault();
        setIsChecked(true);
        if (!problem) {
          props.onSubmit(usernames);
        }
      }}
    >
      <Flex direction="column" gap="4">
        <Text>
          Looks for these usernames on social sites. The sites see the
          usernames, but not whom they are for.
        </Text>
        {suggestions.map(({ title, names }) => (
          <Flex
            key={title}
            direction="column"
            gap="2"
            role="group"
            aria-label={title}
          >
            <Text weight="bold">{title}</Text>
            {names.map(name => (
              <Checkbox
                key={name}
                isSelected={chosen.includes(name)}
                onChange={isSelected =>
                  setChosen(
                    isSelected
                      ? [...chosen, name]
                      : chosen.filter(other => other !== name),
                  )
                }
              >
                {name}
              </Checkbox>
            ))}
          </Flex>
        ))}
        <TextField
          label={suggestions.length > 0 ? 'Other usernames' : 'Usernames'}
          description="With commas between them"
          value={typed}
          onChange={setTyped}
        />
        {isChecked && problem && (
          <Text color="danger" role="alert">
            {problem}
          </Text>
        )}
      </Flex>
    </form>
  );
}

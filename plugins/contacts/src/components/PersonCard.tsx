import { Entity } from '@backstage/catalog-model';
import { useEntityRefLink } from '@backstage/plugin-catalog-react';
import { Card, CardBody, Flex, Text } from '@backstage/ui';
import { MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { nameOf } from '../nameOf';
import { getMainProfiles } from '../sites';

/** Whether a click is for a link to another site. */
const isOnProfile = ({ target }: MouseEvent) =>
  target instanceof Element && target.closest('a[target]') !== null;

/** With a mouse, and not to open the link in another tab. */
const isPlainClick = (event: MouseEvent) =>
  event.detail > 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey;

/**
 * Someone in the list. A click selects them, if that is possible, and a double
 * click opens their page. On the link with
 * the keyboard, Space and Enter do that.
 */
export function PersonCard(props: {
  person: Entity;
  summary: string;
  isSelected: boolean;
  /** Not there for those who can't do anything with a selection. */
  onToggle?: () => void;
}) {
  const { person, summary, isSelected, onToggle } = props;
  const name = nameOf(person);
  const path = useEntityRefLink()(person);
  const navigate = useNavigate();
  const profiles = getMainProfiles(person.metadata.links);
  return (
    // The link in it does the same with the keyboard.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <li
      style={{ cursor: onToggle && 'pointer' }}
      onClickCapture={event => {
        // So that the link with the name selects too, as the rest of the card.
        if (onToggle && isPlainClick(event) && !isOnProfile(event)) {
          event.preventDefault();
        }
      }}
      onClick={event => {
        if (isPlainClick(event) && !isOnProfile(event)) {
          onToggle?.();
        }
      }}
      onDoubleClick={event => {
        if (!isOnProfile(event)) {
          navigate(path);
        }
      }}
    >
      <Card
        style={{
          height: '100%',
          outline: isSelected ? '2px solid var(--bui-ring)' : undefined,
          outlineOffset: -2,
        }}
      >
        <CardBody>
          <Flex gap="3" align="start">
            <Flex
              direction="column"
              gap="1"
              style={{ flex: 1, minWidth: 0, lineHeight: 1.4 }}
            >
              <Text
                weight="bold"
                title={name}
                style={{
                  display: 'block',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  lineHeight: 'inherit',
                }}
              >
                <Link
                  to={path}
                  style={{ color: 'inherit' }}
                  aria-description={isSelected ? 'Selected' : undefined}
                  onKeyDown={event => {
                    if (onToggle && event.key === ' ') {
                      // Else it scrolls.
                      event.preventDefault();
                      onToggle();
                    }
                  }}
                >
                  {name}
                </Link>
              </Text>
              {/* Always two lines high, so that all cards have the same size. */}
              <Text
                variant="body-small"
                color="secondary"
                title={summary}
                style={{
                  display: '-webkit-box',
                  WebkitBoxOrient: 'vertical',
                  WebkitLineClamp: 2,
                  overflow: 'hidden',
                  overflowWrap: 'anywhere',
                  lineHeight: 'inherit',
                  height: '2.8em',
                }}
              >
                {summary}
              </Text>
            </Flex>
            {profiles.map(({ title, url, icon: Icon }) => (
              <a
                key={title}
                href={url}
                target="_blank"
                // Doesn't tell the site which person it was opened from.
                rel="noopener noreferrer"
                aria-label={`${title} of ${name}`}
                title={title}
                style={{
                  display: 'flex',
                  flexShrink: 0,
                  color: 'var(--bui-fg-secondary)',
                }}
              >
                <Icon size={20} aria-hidden="true" />
              </a>
            ))}
          </Flex>
        </CardBody>
      </Card>
    </li>
  );
}

import { Content, Link, Progress } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  Flex,
  Text,
  TextAreaField,
} from '@backstage/ui';
import {
  GLOSSARY_CSV_LIST_SEPARATOR,
  GLOSSARY_CSV_TEMPLATE,
  MAX_IMPORT_ROWS,
  TermImportAction,
  TermImportError,
  TermImportResult,
  parseGlossaryCsv,
} from '@beverts312/backstage-plugin-glossary-common';
import { ChangeEvent, useId, useMemo, useState } from 'react';
import { errorMessage, glossaryApiRef } from '../../api';
import { rootRouteRef, termRouteRef } from '../../routes';
import { useCreatePermissions } from '../usePermissions';

const TEMPLATE_HREF = `data:text/csv;charset=utf-8,${encodeURIComponent(
  GLOSSARY_CSV_TEMPLATE,
)}`;

const ACTION_LABELS: Record<TermImportAction, string> = {
  create: 'New',
  update: 'Update',
  unchanged: 'Unchanged',
};

/** The problems with a file, one per line. */
const ImportErrors = ({ errors }: { errors: TermImportError[] }) => (
  <Alert
    status="danger"
    title={`${errors.length} ${
      errors.length === 1 ? 'problem' : 'problems'
    } to fix before importing`}
    description={
      <ul aria-label="Import problems">
        {errors.map((error, index) => (
          <li key={index}>
            {error.row !== undefined && `Row ${error.row}`}
            {error.field && ` (${error.field})`}
            {error.row !== undefined && ': '}
            {error.message}
          </li>
        ))}
      </ul>
    }
  />
);

/** What the import did, or would do, to each row. */
const ImportRows = ({ result }: { result: TermImportResult }) => {
  const termRoute = useRouteRef(termRouteRef);
  return (
    <Card>
      <CardBody>
        <table aria-label="Import rows" style={{ width: '100%' }}>
          <thead>
            <tr>
              <th align="left">Row</th>
              <th align="left">Term</th>
              <th align="left">Change</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map(row => (
              <tr key={row.row}>
                <td>{row.row}</td>
                <td>
                  {row.termId ? (
                    <Link to={termRoute?.({ slug: row.slug }) ?? row.slug}>
                      {row.name}
                    </Link>
                  ) : (
                    row.name
                  )}
                </td>
                <td>
                  <Badge>{ACTION_LABELS[row.action]}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardBody>
    </Card>
  );
};

/** Reads a chosen file as text. */
function readFile(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

function summarize({ summary }: TermImportResult, applied: boolean) {
  const parts = [
    `${summary.created} ${applied ? 'created' : 'to create'}`,
    `${summary.updated} ${applied ? 'updated' : 'to update'}`,
    `${summary.unchanged} unchanged`,
  ];
  return parts.join(', ');
}

/**
 * `/glossary/import`: creates and updates terms from a CSV file, for those
 * allowed to create terms. The file is checked in the browser, previewed with
 * a dry run, and then imported.
 */
export const ImportTermsPage = () => {
  const glossaryApi = useApi(glossaryApiRef);
  const rootRoute = useRouteRef(rootRouteRef);
  const { loading, canCreate } = useCreatePermissions();
  const fileInputId = useId();

  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [preview, setPreview] = useState<TermImportResult>();
  const [result, setResult] = useState<TermImportResult>();

  const localErrors = useMemo(
    () => (csv.trim() ? parseGlossaryCsv(csv).errors : []),
    [csv],
  );

  const changeCsv = (value: string) => {
    setCsv(value);
    setPreview(undefined);
    setResult(undefined);
    setError(undefined);
  };

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setFileName(file.name);
      try {
        changeCsv(await readFile(file));
      } catch (e) {
        setError(`Could not read ${file.name}: ${errorMessage(e)}`);
      }
    }
  };

  const run = async (dryRun: boolean) => {
    setBusy(true);
    setError(undefined);
    try {
      const response = await glossaryApi.importTerms(csv, { dryRun });
      if (dryRun || !response.applied) {
        setPreview(response);
      } else {
        setPreview(undefined);
        setResult(response);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const changes = preview
    ? preview.summary.created + preview.summary.updated
    : 0;

  let body;
  if (loading) {
    body = <Progress />;
  } else if (!canCreate) {
    body = (
      <Alert
        status="warning"
        title="You cannot import terms"
        description="Only glossary admins can import terms."
      />
    );
  } else if (result) {
    body = (
      <Flex direction="column" gap="3">
        <Alert
          status="success"
          title="Import complete"
          description={summarize(result, true)}
        />
        <ImportRows result={result} />
        <Flex gap="2">
          <ButtonLink variant="primary" href={rootRoute?.() ?? '..'}>
            Back to the glossary
          </ButtonLink>
          <Button variant="secondary" onPress={() => changeCsv('')}>
            Import another file
          </Button>
        </Flex>
      </Flex>
    );
  } else {
    const errors = localErrors.length > 0 ? localErrors : preview?.errors;
    body = (
      <Flex direction="column" gap="3">
        <Text>
          The first row names the columns: <code>name</code>,{' '}
          <code>definition</code> and <code>owner</code> are required;{' '}
          <code>acronyms</code>, <code>synonyms</code> and <code>related</code>{' '}
          are optional and take several values separated by{' '}
          <code>{GLOSSARY_CSV_LIST_SEPARATOR}</code>. A row whose name matches
          an existing term updates it; other rows create terms. Related terms
          are named, and may be other rows or existing terms. Up to{' '}
          {MAX_IMPORT_ROWS} terms at a time.{' '}
          <a href={TEMPLATE_HREF} download="glossary-template.csv">
            Download a template
          </a>
          .
        </Text>
        <Flex align="center" gap="2">
          <label htmlFor={fileInputId}>
            <Text variant="body-medium" weight="bold">
              CSV file
            </Text>
          </label>
          <input
            id={fileInputId}
            type="file"
            accept=".csv,text/csv"
            onChange={onFile}
          />
          {fileName && <Text color="secondary">{fileName}</Text>}
        </Flex>
        <TextAreaField
          label="CSV"
          description="Choose a file above, or paste or edit the CSV here."
          value={csv}
          onChange={changeCsv}
        />
        {error && (
          <Alert status="danger" title="Import failed" description={error} />
        )}
        {errors && errors.length > 0 && <ImportErrors errors={errors} />}
        {preview && preview.errors.length === 0 && (
          <>
            <Alert
              status={changes > 0 ? 'info' : 'success'}
              title={changes > 0 ? 'Ready to import' : 'Nothing to change'}
              description={summarize(preview, false)}
            />
            <ImportRows result={preview} />
          </>
        )}
        <Flex gap="2">
          <Button
            variant={preview ? 'secondary' : 'primary'}
            isDisabled={busy || !csv.trim() || localErrors.length > 0}
            onPress={() => run(true)}
          >
            Preview
          </Button>
          {preview && preview.errors.length === 0 && changes > 0 && (
            <Button
              variant="primary"
              isDisabled={busy}
              onPress={() => run(false)}
            >
              {`Import ${changes} ${changes === 1 ? 'term' : 'terms'}`}
            </Button>
          )}
          <ButtonLink variant="tertiary" href={rootRoute?.() ?? '..'}>
            Cancel
          </ButtonLink>
        </Flex>
      </Flex>
    );
  }

  return (
    <Content>
      <Flex direction="column" gap="4">
        <Text as="h1" variant="title-large">
          Import terms
        </Text>
        {body}
      </Flex>
    </Content>
  );
};

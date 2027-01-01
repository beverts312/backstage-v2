# People

This is about people you know who can't sign in. Each has a page with their birthday,
job, phone numbers, relationships and social profiles, and the home page shows the next
birthdays.

> **These are other people's personal details, in an app on the internet.** Only those you
> list can see that a person exists. Keep the list short, and only write down what you
> would be fine with them reading.

## Setting it up

People are YAML files in the folder `people` of the catalog repo, which has to be
private. `app-config.yaml` has all of this already:

```yaml
people:
  readers: [] # users and groups who may see people
  admins: [group:default/admins] # who may also change them, and search for profiles
  catalogRepo:
    url: https://github.com/beverts312/catalog
catalog:
  locations:
    - type: url
      target: https://github.com/beverts312/catalog/blob/main/people/*.{yaml,yml}
      rules:
        - allow: [User]
```

`GITHUB_TOKEN` in `deploy/.env` needs write access to the contents of that repo, and its
`main` has to allow commits without a pull request.

They can be [in a bucket](#keeping-people-in-a-bucket) instead.

To use the plugins in another Backstage app, start with the
[catalog module](../plugins/catalog-backend-module-contacts/README.md). **That app needs a
permission policy that hides people**, as the one here does.

### Keeping people in a bucket

People can be in a private Google Cloud Storage bucket instead of the catalog repo. Use one that
has nothing else, as whoever can read it can see everyone in it.

1. Make a bucket and an account as in [Entities from a bucket](bucket-catalog.md#setting-up-google-cloud),
   but give the account the role `roles/storage.objectUser`, as it also writes. All buckets in
   `gcs.buckets` use the same account, so if you have one already, give that one the role on the new bucket.
2. Copy the files, if there are any. This is in a checkout of the catalog repo:

   ```sh
   gcloud storage cp 'people/*' gs://my-people/people/
   ```

3. Add this to `deploy/local/app-config.local.yaml`, to what is there under `gcs` and `catalog.providers.gcs`:

   ```yaml
   gcs:
     credentials:
       $file: ./gcs-reader.json
     buckets:
       - name: my-people
   people:
     catalogRepo: null # people are either in the repo or in the bucket
     catalogBucket:
       name: my-people
   catalog:
     providers:
       gcs:
         people:
           bucket: my-people
           pattern: 'people/*.{yaml,yml}'
           allow: [User]
   ```

4. [Deploy](deployment.md#updating). The catalog goes on using the files in the repo while they are there.
5. Replace the files in the folder `people` of the catalog repo with one that only has a comment, such as
   `people/moved.yaml` with `# People are in a bucket now.`. **Don't leave the folder empty:** the catalog takes that for
   an error, and keeps the people from before. Instead, you can remove the folder from `catalog.locations`.
6. Press the refresh button on the page of any of them, or wait up to 3 hours. They go away, and come back from the
   bucket within 10 minutes. After that, changes in Backstage show right away, and changes to the files themselves
   within 10 minutes.

If another provider in `catalog.providers.gcs` reads the same bucket, keep the folder out of its `pattern`, such as with
`{*.{yaml,yml},!(people)/**/*.{yaml,yml}}`. Otherwise it logs a warning for each person in each scan.

A bucket has no commits, so there is no history unless you turn on object versioning. See the
[backend's README](../plugins/contacts-backend/README.md#people-in-a-bucket) for what else is different.

## Giving someone access

Add their user or a group to `people.readers` or `people.admins`, and
[deploy](deployment.md#updating):

|                                                 | Admin | Reader | Anyone else |
| ----------------------------------------------- | ----- | ------ | ----------- |
| See people, also in search and on the home page | yes   | yes    | no          |
| Add, change and delete them                     | yes   | no     | no          |
| Search for their social profiles                | yes   | no     | no          |

Some others can get to people as well:

- Those who can read the catalog repo on GitHub, or the bucket in Google Cloud.
- Services with a token that can read the catalog, such as the Temporal worker's.
- Storage admins, if a bucket has catalog files or backups with people in them.
- `temporal.admins`, who see the usernames, results and person of each search.

The [permission policy](../plugins/permission-backend-module-app-policy/README.md#rules) has the
details.

**Details of someone who can sign in are for everyone.** They have the namespace `default`,
which isn't hidden.

## Adding people

1. Open **People** (`/people`) and press **Add person**. Only the name is required.
2. Press **Add**. Their page opens once the catalog has them, normally in a few seconds.
3. To change or delete them, press **Edit** on their page.

A birthday is `1990-06-14`, or `06-14` if you don't know the year. Add a relationship on one
side only: Backstage adds the other side to the other person, and also changes or removes both together. If the other person can sign in, only those who may see
the person see it on their page.

### Companies

Companies are entities of the kind `Company`, which everyone can see. Add one as a file in `companies/` of the catalog
repo:

```yaml
# companies/example.yaml
apiVersion: people.beverts312.io/v1alpha1
kind: Company
metadata:
  name: example
  title: Example Corp
```

Then choose it in the form of a person, with when they started and left. For a colleague, **Worked together** has the companies where
you were colleagues, each with how (coworker, partner, sales or other) and when. It is saved for both people. The page of a company
shows who works or worked there, and only to those who may see these people.

For a friend, **How they met** is a school, college, work, or through a friend, who can be chosen in **Met through**. It is saved
for both people too. The graph then connects you to that friend, and them to the one you met, without a line from you to the latter.

For someone you hire, such as a plumber or a tattoo artist, choose **Service provider**, and say what they do. You are their
**Client** then.

### Duplicates and relationships

If someone is there twice, click both on **People** and press **Merge**, or press **Merge** on the page of one of them, which
suggests who may be the same. It moves everything to the one that you keep, also the relationships of others with them.

To change only whom someone has relationships with, press **Edit** on the card **Relationships** of their page. One that
is only on the other person's page, such as one of the type **Other**, is changed there, and the form has a link to it.

To add the same relationship to several people, such as your colleagues, click them on **People**
and press **Add relationships**. A double click opens the page of someone.

The list on **People** can show only those who are something to you, such as your family, or those
who have no relationship with you yet (**Not set**). **None** has only those of them who aren't connected to you through others
either.

The tab **Relationships** of **People** has a graph of whom you know, and whom those know. You are in the middle, with
your family above, below and beside you, friends on the left, and colleagues, service providers and clients on the right. Press **+** on someone to see
whom they know. Add your own user to the
relationships of people to see them there. Filters above it limit the types of relationships and what people are to
you. Your browser remembers the filters of both tabs, and whom you expanded.

A relationship can have a start, and one with a spouse also an end: `2015`, `2015-06` or `2015-06-20`.

In the repo, each change is a commit. You can also write the files yourself. The
[field reference](../plugins/contacts-common/README.md#fields) has every field.

## Showing them on a map

The page of a person can have a map of their location, which can be anything from a full address
to a country. This is off by default, as it **sends the location to Google** whenever someone sees
the map. Google doesn't get the person's name.

Write `Springfield, IL` instead of `Springfield`, and `United States` instead of `US`, or the map
[can show a business](../plugins/maps/README.md#writing-a-location) with that name.

To turn it on, make a key as in the [maps README](../plugins/maps/README.md#keys), and add this to
`deploy/local/app-config.local.yaml`:

```yaml
maps:
  embed:
    apiKey: <the key>
  people:
    enabled: true
```

With this on, people are also on the [**Map** page](../plugins/maps/README.md#the-page), for those
who may see them. For that, the backend sends Google the locations of all of them.

## Searching for social profiles

This looks for usernames on about 40 sites. It needs the
[Temporal stack](../temporal/README.md) and its
[Sherlock worker](../temporal/README.md#profile-search), on the same machine as Backstage:

1. In `temporal/.env`, add `sherlock` to `COMPOSE_PROFILES`, with a comma after what is there.
2. In `temporal`, run `docker compose up -d --build`.
3. Connect Backstage to Temporal in `deploy/local/app-config.local.yaml`, as in
   [Entity refs](../temporal/README.md#entity-refs), if it isn't yet.

Then, on the page of a person:

1. Press **Find profiles**. If it is off, the text next to it says why.
2. Choose up to 5 usernames. Those that the person is known to have are ticked. Guesses from their
   name are often someone else's.
3. Press **Search**. You can close the page, and come back to it later.
4. **Open each profile, and check that it is the right person.** A match only means that somebody has
   the username there.
5. Tick those that are right, and press **Add selected**. That also saves their usernames.

**Couldn't check** means that a site blocked the search or didn't answer, so the profile may still exist.
To search fewer sites, set
[`people.search.sites`](../plugins/contacts-backend/README.md#searching-for-profiles).

## Removing someone completely

Deleting a person takes them off every page, but not out of the history of the repo or out of
Temporal. To remove the rest, do all of these. `jane-example` is the name at the end of the URL of their
page.

### 1. Delete the person

Press **Edit** and then **Delete…** on their page. Then remove them from the relationships of other
people, which can still name them. This lists the files, in a checkout of the catalog repo:

```sh
git pull && git grep -l jane-example
```

The catalog forgets them within a minute, and search the next time that it indexes the catalog.

### 2. Rewrite the history of the catalog repo

If people are in a bucket, this is only for those who were in the repo before. A bucket keeps
deleted objects for 7 days by default, and older versions for longer if it has object versioning. This lists what it
still has, and `gcloud storage rm` deletes a version by its URL with `#` and the number:

```sh
gcloud storage ls --all-versions gs://my-people/people/
gcloud storage ls --soft-deleted gs://my-people/people/
```

Nobody can delete soft-deleted objects early. They go by themselves.

> **This can't be undone, and changes the ID of every later commit.** Merge or close open pull requests
> first, and tell everyone with a checkout to clone the repo again: one push from an old one brings
> everything back.

With [git-filter-repo](https://github.com/newren/git-filter-repo#how-do-i-install-it) installed:

```sh
git clone --mirror https://github.com/beverts312/catalog.git catalog-rewrite.git
cp -R catalog-rewrite.git catalog-before.git # until you know that it worked
cd catalog-rewrite.git
echo 'jane-example==>removed' > ../names.txt
git filter-repo --path people/jane-example.yaml --path contacts/jane-example.yaml --invert-paths \
  --replace-text ../names.txt --replace-message ../names.txt
```

This removes their file, also from the folder `contacts`, where it was before, and replaces their name everywhere else, also in commit messages. It replaces it
inside longer names too, such as `jane-example-2`. If their file had another name, use that for `--path`.
**If others are in the same file, leave out `--path` and `--invert-paths`**, or they are gone as well.
Add a line to `names.txt` for each detail to remove instead, such as their phone number.

Check that nothing is left. This should print `0`:

```sh
git log --all -p | grep -c -i jane-example
```

Then push it. `main` has to allow force pushes for this:

```sh
git push --force https://github.com/beverts312/catalog.git 'refs/heads/*:refs/heads/*' 'refs/tags/*:refs/tags/*'
```

Afterwards, delete `catalog-before.git`, `names.txt` and old checkouts. GitHub still has the old commits for
those who know their ID, and in pull requests. Only
[GitHub Support](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)
can remove those.

### 3. Delete their searches in Temporal

Temporal deletes them by itself after 30 days. To do it now, on the machine that runs it:

```sh
temporal() {
  docker run --rm --network container:backstage-temporal-temporal-1 --entrypoint temporal \
    temporalio/admin-tools:1.33.0 "$@"
}
temporal workflow list --query "WorkflowType = 'findProfilesWorkflow'" --limit 1000 -o json |
  jq -r '.[] | select(.memo.fields | .person == "user:people/jane-example" or .contact == "user:contacts/jane-example") | .execution.workflowId' |
  while read -r id; do temporal workflow delete --yes --workflow-id "$id" </dev/null; done
```

Searches that you started in another way, such as with the `temporal` command, don't say whom they were for.
Look for those in the Temporal UI.

### 4. Delete where they are

If people are on maps and there is a key for geocoding, the database has the coordinates of their
location for up to 28 days. It doesn't say whose they are. To delete those of everyone now, which
Backstage then looks up again:

```sh
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env exec -T postgres \
  psql -U backstage -d backstage_plugin_maps -c 'DELETE FROM positions'
```

### 5. Delete logs and backups

- **Audit events** in `deploy/logs/audit-*.jsonl` and the log of the container have the name of the person, but no
  details. They also show who saw or changed what, so decide whether you need them.
- **[Backups](deployment.md#backups)** of Backstage have the person as it was. Delete those from before step 1,
  once you have a newer one.

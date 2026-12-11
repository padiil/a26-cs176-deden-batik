## What

<!-- Short description of the change -->

## Area

- [ ] Front-end
- [ ] Back-end
- [ ] AI service
- [ ] Data science
- [ ] API contract (`docs/api/`)

## API contract checklist

- [ ] No request/response shape changed, **or** the OpenAPI file and `api-notes.md` are updated in this PR and `info.version` is bumped
- [ ] Contract changes approved by Dwi (BE) and Najwa (FE); AI service changes also by Iqbal or Fadhil

## Safety

- [ ] No `.env`, API keys, passwords, or raw UMKM data (note photos, customer names, prices)
- [ ] Notebook outputs contain no customer names, prices, or connection strings (Clear All Outputs if the notebook reads raw data)
- [ ] Dummy data is labelled `dummy`

## How it was tested

<!-- Commands, screenshots, test scenario from the Project Plan -->

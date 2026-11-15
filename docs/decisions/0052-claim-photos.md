# 0052: Photos on claims

Date: 2026-11-15. Status: accepted.

## Context

A damage or shortage claim is hard to judge without pictures. Claims (decision 0051) launched without photos.

## Decision

- A claim photo is an ordinary bilty photo (decision 0018) with `claimId` set and category **Damage**, whatever the upload said. It goes through `StorageService` like every other photo, is shown through short-lived links, and is removed only by marking it removed.
- **The customer** adds photos from the Claims page in their portal, to their own claim, while it is open or being looked into: up to 10 per claim. **The office** (Bilties: Edit) adds them from the claim page at any time.
- Both see a claim's photos without the name of whoever took them (`PublicPhotoDto`). Office staff also see them among the bilty's photos.

## Consequences

- No separate photo store or rules for claims: removal, size and type checks are the bilty photo rules.

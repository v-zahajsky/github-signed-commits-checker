# GitHub Commit Signing Checker

Apify actor, který pro zadané GitHub organizace a týmy zkontroluje, zda poslední commit každého člena v jeho posledním PR je podepsaný GPG/SSH klíčem.

Výstup: JSON dataset + HTML report s filtrováním podle organizace, stavu podpisu a vyhledáváním podle username.

## Požadovaný token

Potřebuješ **GitHub Personal Access Token (classic)** s těmito scopes:

- `read:org` — přístup k seznamu členů organizace a týmů
- `repo` — pokud chceš zahrnout i private repozitáře

Token vytvoříš na: Settings → Developer settings → Personal access tokens → Tokens (classic)

# Contributing

Bug reports and focused pull requests are welcome. For a larger change, open an issue first.

```bash
npm ci --ignore-scripts
npm run check
```

`npm run check` runs linting, formatting, type checking and the tests. Before opening a pull request:

- add or update a test for the behaviour you changed;
- use a [Conventional Commits](https://www.conventionalcommits.org/) message such as `fix: reject empty input`;
- explain any new dependency. This project keeps them to a minimum.

Never include credentials or personal data in issues, tests or fixtures.
By contributing you agree that your work is licensed under the MIT License, and to follow the
[Code of Conduct](CODE_OF_CONDUCT.md).

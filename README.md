# Walking on words

Type any word and it becomes the bridge.

**[Play it](https://dhruvr-16.github.io/walking-on-words/)**

You cross the sea on the words you type, and what matters is a word's shape:

- Tall letters (`b d f h k l t`) ring the bells above.
- Hanging letters (`g j p q y`) hook the fish below.
- Storm clouds strike tall letters, and jellyfish sting hanging ones.
- From the third crossing on, a tide follows you and swallows your words. Every bell or fish pushes it back.

Each word holds once per crossing. Press `?` for a word that fits.

## Run it locally

No build step and nothing to install:

```
python3 -m http.server 8417
```

Then open http://localhost:8417.

## Files

- `rules.js`: the rules, crossings and dictionary checks, with no drawing in it
- `game.js`: drawing, sound and controls
- `words.csv`: the word list, taken from Webster's Second International (`web2`), whose 1934 copyright has lapsed
- `rules.test.js`: tests, run with `node --test`

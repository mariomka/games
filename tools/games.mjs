// What the home page says. The first language is the one in the page before its script runs.
export const languages = {
    es: {
        name: "Español",
        title: "Juegos",
        description: "Elige un juego y empieza a jugar en el navegador, en el ordenador o en el móvil.",
        choose: "Idioma",
        play: "Jugar",
    },
    en: {
        name: "English",
        title: "Games",
        description: "Pick a game and start playing in your browser, on a computer or a phone.",
        choose: "Language",
        play: "Play",
    },
};

// `isPublished` is the switch: only those games are on the site. `save` is where a game with a choice of language keeps its
// records in localStorage. See `engine/web/language.js`. `tests` run on the Wasm of the build before it is published.
export const games = [{
    folder: "sky-post",
    isPublished: true,
    tests: ["sky-post/web/test.mjs", "sky-post/web/faults.mjs"],
    recipe: "web",
    cover: "story-ladder",
    save: "correo-del-cielo.v1",
    texts: {
        es: {
            title: "Correo del cielo",
            line: "Ayuda a Pía y Olmo a repartir seis cartas con cien años de retraso.",
            players: "1 o 2 jugadores",
            controls: "Teclado, mando o pantalla táctil",
        },
        en: {
            title: "Sky Post",
            line: "Help Pía and Olmo deliver six letters a hundred years late.",
            players: "1 or 2 players",
            controls: "Keyboard, controller or touch",
        },
    },
}, {
    folder: "night-toys",
    isPublished: true,
    tests: ["night-toys/web/test.mjs"],
    recipe: "night-toys-web",
    cover: "cover",
    texts: {
        es: {
            title: "Juguetes de noche",
            line: "Ayuda a los juguetes que se despiertan cuando todos duermen. Sin prisa y sin nada que leer.",
            players: "1 o 2 jugadores, desde 5 años",
            controls: "Teclado, mando o pantalla táctil",
        },
        en: {
            title: "Night Toys",
            line: "Help the toys that wake up when everyone is asleep. No hurry and nothing to read.",
            players: "1 or 2 players, ages 5 and up",
            controls: "Keyboard, controller or touch",
        },
    },
}, {
    folder: "quiz-night",
    isPublished: false,
    tests: ["quiz-night/web/test.mjs"],
    recipe: "quiz-night-web",
    cover: "cover",
    texts: {
        es: {
            title: "¡Lo tengo!",
            line: "Tirad el dado, elegid una casilla y acertad: preguntas para mayores y para niños en la misma mesa.",
            players: "De 1 a 8 jugadores, en español",
            controls: "Teclado, mando o pantalla táctil",
        },
        en: {
            title: "¡Lo tengo!",
            line: "Roll the die, pick a space and get it right: a family quiz with questions for adults and for children.",
            players: "1 to 8 players, in Spanish",
            controls: "Keyboard, controller or touch",
        },
    },
}];

export const published = games.filter(game => game.isPublished);

// Each home preview in tools/share is named for exactly the games it shows, in folder order.
export const previews = {
    "sky-post": "En Correo del cielo, Pía tiende la mano a Olmo desde la escalera de un dirigible.",
    "night-toys+quiz-night+sky-post": "Pía y Olmo bajo la aurora en Correo del cielo. El oso y el robot en el dormitorio de Juguetes de noche. Los muñecos sobre el tablero de ¡Lo tengo!",
    "night-toys+sky-post": "Pía y Olmo bajo la aurora en Correo del cielo. El oso y el robot en el dormitorio de Juguetes de noche.",
};

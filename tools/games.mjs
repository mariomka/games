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

// `save` is where the game keeps its records in localStorage. See `engine/web/language.js`.
export const games = [{
    folder: "sky-post",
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
}];

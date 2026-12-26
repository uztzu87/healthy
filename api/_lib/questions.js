"use strict";

/*
 * The survey, in order. `correct` is the index of the right option, or null when
 * there is none. `sensitive` questions only show a breakdown once enough people
 * have answered, so nobody can be singled out.
 */
module.exports = [
  {
    text: "¿Cuántas cucharaditas de azúcar tiene un vaso (240 ml) de Coca-Cola regular?",
    options: ["1 cucharadita", "2 cucharaditas", "4 cucharaditas", "8 cucharaditas"],
    correct: 2,
    note: "Un vaso tiene unos 16 g de azúcar, casi 4 cucharaditas. Si te sirves dos vasos, ya son 8."
  },
  {
    text: "¿Tienes diabetes o prediabetes?",
    options: ["Sí, diabetes", "Sí, prediabetes", "No", "No sé"],
    correct: null,
    sensitive: true,
    note: "Si no sabes, una prueba de sangre lo aclara. Tu respuesta es anónima."
  },
  {
    text: "¿Se puede tener diabetes sin sentir ningún síntoma?",
    options: ["Sí", "No"],
    correct: 0,
    note: "La diabetes tipo 2 puede pasar años sin dar señales. Por eso la prueba importa más que cómo te sientes."
  },
  {
    text: "¿Se puede curar la diabetes?",
    options: ["Sí", "No"],
    correct: 1,
    note: "Hoy no tiene cura. La tipo 2 a veces entra en remisión, pero los controles siguen. No dejes tus medicinas por tu cuenta."
  }
];

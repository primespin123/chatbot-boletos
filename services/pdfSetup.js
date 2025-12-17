/* =====================================================
   CONFIGURAÇÃO COMPARTILHADA DO PDFJS
   
   Este arquivo centraliza a configuração do pdfjs-dist
   para evitar duplicação de código em múltiplos arquivos.
===================================================== */

const pdfjsLib = require("pdfjs-dist/legacy/build/pdf.js");
const { createCanvas } = require("canvas");
const { JSDOM } = require("jsdom");

/* ================= SETUP GLOBAL PARA NODE.JS ================= */
const { window } = new JSDOM("");

global.DOMMatrix = window.DOMMatrix;
global.ImageData = window.ImageData;
global.Path2D = window.Path2D;
global.document = window.document;
global.CanvasRenderingContext2D = createCanvas(1, 1).getContext("2d").constructor;

/* ================= EXPORTS ================= */
module.exports = {
  pdfjsLib,
  createCanvas,
  JSDOM
};

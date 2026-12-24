export const sparkModels = [
  {id:'qwen4-code',label:'Qwen4 Code',runner:'llama.cpp',operations:['conversation'],maxInputs:0},
  {id:'qwen-image-21',label:'Qwen Image 2.1',runner:'comfy',operations:['generate','edit'],maxInputs:10},
  {id:'z-image-turbo',label:'Z-Image Turbo',runner:'comfy',operations:['generate'],maxInputs:0},
  {id:'flux1-dev',label:'FLUX.1 dev',runner:'diffusers',operations:['generate'],maxInputs:0},
  {id:'klein-4b',label:'FLUX.2 Klein 4B',runner:'comfy',operations:['generate','edit'],maxInputs:4},
] as const;

export type ImageModel = Exclude<typeof sparkModels[number]['id'], 'qwen4-code'>;

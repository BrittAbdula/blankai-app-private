from PIL import Image,PngImagePlugin
im=Image.new('RGBA',(32,32),(0,0,0,0))
for y in range(32):
 for x in range(16): im.putpixel((x,y),(0,180,220,255))
meta=PngImagePlugin.PngInfo()
meta.add_text('parameters','Demonstration only: cyan rectangle\nNegative prompt: none\nSteps: 20, Sampler: Euler, CFG scale: 7, Seed: 42, Size: 32x32, Model: example-only')
meta.add_text('prompt','{"demo": "illustrative graph placeholder, not an executable ComfyUI graph"}')
meta.add_text('workflow','{"demo": "illustrative workflow placeholder, not an executable ComfyUI workflow"}')
im.save('png-metadata-demo.png',pnginfo=meta)

#!/usr/bin/env python3
"""Kit Instagram Cofre: perfil, fotos 4:5, escenas de vídeo 9:16 y portadas."""
import math, os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

BASE = os.path.expanduser("~/workspace/cofre/instagram")
LOGO = Image.open(os.path.expanduser("~/workspace/cofre/frontend/public/cofre-logo.png")).convert("RGBA")
FD = "/usr/share/fonts/truetype/noto/"
def F(name, size): return ImageFont.truetype(FD + name, size)
XB = lambda s: F("NotoSans-ExtraBold.ttf", s)
B  = lambda s: F("NotoSans-Bold.ttf", s)
SB = lambda s: F("NotoSans-SemiBold.ttf", s)
RG = lambda s: F("NotoSans-Regular.ttf", s)
MD = lambda s: F("NotoSans-Medium.ttf", s)

NAVY=(21,67,79); DEEP=(9,38,46); MID=(27,85,102); GOLD=(232,185,60); GOLDL=(246,211,110)
CREAM=(248,244,233); SOFT=(198,220,226); WHITE=(255,255,255); INK=(16,42,50)

def lerp(a,b,t): return tuple(int(a[i]+(b[i]-a[i])*t) for i in range(3))

def bg(w,h):
    img=Image.new("RGB",(w,h))
    px=img.load()
    for y in range(h):
        t=y/h
        c=lerp(DEEP,NAVY,min(1,t*1.6)) if t<0.62 else lerp(NAVY,MID,(t-0.62)/0.38)
        for x in range(0,w,4):
            for dx in range(4):
                if x+dx<w: px[x+dx,y]=c
    return img.convert("RGBA")

def orb(img,cx,cy,r,color,alpha=200,blur=None):
    """Esfera líquida con luz, brillo especular y sombra."""
    blur = blur or max(6,r//14)
    S=r*2+blur*6
    layer=Image.new("RGBA",(S,S),(0,0,0,0))
    d=ImageDraw.Draw(layer)
    o=blur*3
    # cuerpo con degradado radial (anillos)
    steps=42
    for i in range(steps,0,-1):
        t=i/steps
        rr=r*t
        c=lerp(lerp(color,(255,255,255),0.42), tuple(int(v*0.72) for v in color), t**0.75)
        d.ellipse([o+r-rr,o+r-rr,o+r+rr,o+r+rr],fill=c+(alpha,))
    # terminador oscuro inferior
    sh=Image.new("RGBA",(S,S),(0,0,0,0)); ds=ImageDraw.Draw(sh)
    ds.ellipse([o+r*0.25,o+r*0.62,o+r*1.85,o+r*2.05],fill=(0,20,26,62))
    sh=sh.filter(ImageFilter.GaussianBlur(r//5))
    mask=Image.new("L",(S,S),0); ImageDraw.Draw(mask).ellipse([o,o,o+2*r,o+2*r],fill=255)
    sa=sh.split()[3].point(lambda a:a)
    from PIL import ImageChops
    sh.putalpha(ImageChops.multiply(sa,mask))
    layer=Image.alpha_composite(layer,sh)
    # brillo especular
    hl=Image.new("RGBA",(S,S),(0,0,0,0)); dh=ImageDraw.Draw(hl)
    dh.ellipse([o+r*0.42,o+r*0.32,o+r*0.92,o+r*0.68],fill=(255,255,255,105))
    dh.ellipse([o+r*0.54,o+r*0.40,o+r*0.80,o+r*0.60],fill=(255,255,255,150))
    hl=hl.filter(ImageFilter.GaussianBlur(max(4,r//16)))
    layer=Image.alpha_composite(layer,hl)
    # borde luminoso
    d=ImageDraw.Draw(layer)
    d.ellipse([o+2,o+2,o+2*r-2,o+2*r-2],outline=(255,255,255,70),width=max(2,r//60))
    layer=layer.filter(ImageFilter.GaussianBlur(blur//3))
    img.alpha_composite(layer,(int(cx-S/2),int(cy-S/2)))
    return img

def scene(w,h,seed=0):
    img=bg(w,h)
    # resplandores ambientales
    glow=Image.new("RGBA",(w,h),(0,0,0,0)); dg=ImageDraw.Draw(glow)
    dg.ellipse([-w*0.35,-h*0.22,w*0.55,h*0.30],fill=(46,120,138,90))
    dg.ellipse([w*0.45,h*0.62,w*1.35,h*1.12],fill=(232,185,60,52))
    img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(120)))
    orb(img,w*0.87,h*0.085,int(w*0.15),GOLD,240)
    orb(img,w*0.04,h*0.88,int(w*0.15),(72,152,172),220)
    orb(img,w*0.94,h*0.76,int(w*0.07),(128,198,212),205)
    orb(img,w*0.12,h*0.15,int(w*0.045),GOLDL,210)
    orb(img,w*0.80,h*0.46,int(w*0.035),(150,205,218),170)
    return img


def rr(d,box,radius=20,**kw):
    box=[int(v) for v in box]
    radius=max(1,min(int(radius),(box[2]-box[0])//2-1,(box[3]-box[1])//2-1))
    d.rounded_rectangle(box,radius=radius,**kw)

def glass(img,box,radius=44,fill=(255,255,255,30),outline=(255,255,255,84),width=2):
    box=[int(v) for v in box]
    radius=max(1,min(radius,(box[2]-box[0])//2-1,(box[3]-box[1])//2-1))
    layer=Image.new("RGBA",img.size,(0,0,0,0)); d=ImageDraw.Draw(layer)
    rr(d,box,radius=radius,fill=fill,outline=outline,width=width)
    img.alpha_composite(layer); return img

def text_c(img,cx,y,s,font,fill=CREAM,spacing=6):
    d=ImageDraw.Draw(img)
    lines=s.split("\n"); th=sum(font.size+spacing for _ in lines)-spacing
    yy=y
    for ln in lines:
        w=d.textlength(ln,font=font)
        d.text((cx-w/2,yy),ln,font=font,fill=fill)
        yy+=font.size+spacing
    return y+th

def wrap(s,font,maxw,draw):
    words=s.split(); lines=[]; cur=""
    for wd in words:
        t=(cur+" "+wd).strip()
        if draw.textlength(t,font=font)<=maxw: cur=t
        else: lines.append(cur); cur=wd
    if cur: lines.append(cur)
    return "\n".join(lines)

def eyebrow(img,cx,y,s):
    f=B(34); d=ImageDraw.Draw(img)
    s="   ".join(" ".join(list(wd)) for wd in s.split(" "))
    w=d.textlength(s,font=f)
    # pastilla
    pad=34; box=[cx-w/2-pad,y-14,cx+w/2+pad,y+58]
    glass(img,box,radius=36,fill=(232,185,60,34),outline=(246,211,110,130))
    d.text((cx-w/2,y),s,font=f,fill=GOLDL)
    return y+86

def paste_logo(img,cx,cy,size):
    lg=LOGO.resize((size,size),Image.LANCZOS)
    # sombra suave
    pad=90
    sil=Image.new("RGBA",(size+2*pad,size+2*pad),(0,0,0,0))
    sil.paste((4,18,24,95),(pad,pad),lg.split()[3])
    img.alpha_composite(sil.filter(ImageFilter.GaussianBlur(30)),
                        (int(cx-size/2)-pad,int(cy-size/2)-pad+16))
    img.alpha_composite(lg,(int(cx-size/2),int(cy-size/2)))

def footer(img,w,h):
    text_c(img,w/2,h-118,"@cofre.app",SB(40),fill=(220,235,238,235))

def check(img,cx,cy,r,bgc=GOLD,fg=INK):
    d=ImageDraw.Draw(img)
    d.ellipse([cx-r,cy-r,cx+r,cy+r],fill=bgc)
    d.line([(cx-r*0.45,cy+r*0.02),(cx-r*0.12,cy+r*0.38),(cx+r*0.5,cy-r*0.36)],fill=fg,width=max(5,r//5),joint="curve")

def camera_icon(d,cx,cy,s,color):
    rr(d,[cx-s,cy-s*0.62,cx+s,cy+s*0.72],radius=int(s*0.32),outline=color,width=max(5,s//9))
    rr(d,[cx-s*0.42,cy-s*0.95,cx+s*0.42,cy-s*0.55],radius=int(s*0.18),fill=color)
    d.ellipse([cx-s*0.4,cy-s*0.36,cx+s*0.4,cy+s*0.44],outline=color,width=max(5,s//9))
    d.ellipse([cx-s*0.13,cy-s*0.09,cx+s*0.13,cy+s*0.17],fill=color)

def mic_icon(d,cx,cy,s,color):
    rr(d,[cx-s*0.34,cy-s,cx+s*0.34,cy+s*0.35],radius=int(s*0.34),fill=color)
    d.arc([cx-s*0.62,cy-s*0.45,cx+s*0.62,cy+s*0.72],start=0,end=180,fill=color,width=max(5,s//8))
    d.line([(cx,cy+s*0.72),(cx,cy+s)],fill=color,width=max(5,s//8))
    d.line([(cx-s*0.4,cy+s),(cx+s*0.4,cy+s)],fill=color,width=max(5,s//8))

def phone(img,cx,top,w=600):
    """Móvil con la interfaz de Inicio de Cofre."""
    h=int(w*1.92); x0=int(cx-w/2); y0=top
    sh=Image.new("RGBA",img.size,(0,0,0,0)); ds=ImageDraw.Draw(sh)
    rr(ds,[x0,y0+26,x0+w,y0+h+26],radius=76,fill=(3,16,21,170))
    img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(34)))
    d=ImageDraw.Draw(img)
    rr(d,[x0,y0,x0+w,y0+h],radius=76,fill=(10,26,32),outline=(255,255,255,90),width=3)
    m=16; sx,sy,sw,shh=x0+m,y0+m,w-2*m,h-2*m
    # pantalla
    scr=Image.new("RGBA",(sw,shh),(0,0,0,0)); sd=ImageDraw.Draw(scr)
    for yy in range(shh):
        sd.line([(0,yy),(sw,yy)],fill=lerp((238,244,244),(222,233,234),yy/shh))
    mask=Image.new("L",(sw,shh),0); rr(ImageDraw.Draw(mask),[0,0,sw,shh],radius=62,fill=255)
    img.paste(scr,(sx,sy),mask)
    d=ImageDraw.Draw(img); u=sw/560.0
    # notch
    rr(d,[cx-70*u,sy+16*u,cx+70*u,sy+42*u],radius=int(13*u),fill=(10,26,32))
    # cabecera
    lg=LOGO.resize((int(56*u),int(56*u)),Image.LANCZOS)
    img.alpha_composite(lg,(int(sx+34*u),int(sy+64*u)))
    d.text((sx+106*u,sy+70*u),"Cofre",font=XB(int(40*u)),fill=INK)
    rr(d,[sx+sw-196*u,sy+66*u,sx+sw-34*u,sy+118*u],radius=int(26*u),fill=(255,255,255,235))
    d.text((sx+sw-172*u,sy+76*u),"Mi cuenta",font=SB(int(27*u)),fill=NAVY)
    # héroe
    hx,hy,hw,hh=sx+30*u,sy+150*u,sw-60*u,300*u
    hero=Image.new("RGBA",(int(hw),int(hh)),(0,0,0,0))
    for yy in range(int(hh)):
        ImageDraw.Draw(hero).line([(0,yy),(hw,yy)],fill=lerp((27,90,104),(13,47,56),yy/hh))
    orb(hero,hw*0.94,hh*0.12,int(105*u),GOLD,225)
    orb(hero,hw*0.02,hh*1.02,int(80*u),(64,140,160),200)
    hm=Image.new("L",hero.size,0); rr(ImageDraw.Draw(hm),[0,0,hw,hh],radius=int(44*u),fill=255)
    img.paste(hero,(int(hx),int(hy)),hm)
    d=ImageDraw.Draw(img)
    d.text((hx+38*u,hy+36*u),"TE QUEDA PARA GASTAR",font=B(int(26*u)),fill=(214,232,236))
    d.text((hx+36*u,hy+82*u),"312,40 €",font=XB(int(84*u)),fill=WHITE)
    d.text((hx+38*u,hy+190*u),"Te quedan 12 días de mes",font=MD(int(29*u)),fill=(205,226,231))
    for i,(lab,val) in enumerate([("Entró","+1.450 €"),("Salió","-612 €")]):
        bx=hx+38*u+i*212*u
        glass(img,[bx,hy+234*u,bx+196*u,hy+282*u],radius=int(24*u),fill=(255,255,255,36),outline=(255,255,255,80))
        d.text((bx+20*u,hy+245*u),f"{lab}  {val}",font=SB(int(24*u)),fill=WHITE)
    # botón principal
    by=hy+hh+30*u
    rr(d,[sx+30*u,by,sx+sw-30*u,by+92*u],radius=int(46*u),fill=GOLD)
    t="+  Apuntar gasto"; f=XB(int(38*u))
    d.text((cx-d.textlength(t,font=f)/2,by+24*u),t,font=f,fill=INK)
    # dos acciones
    ay=by+118*u; aw=(sw-84*u)/2
    for i,(lab,kind) in enumerate([("Foto del ticket","cam"),("Asistente","mic")]):
        ax=sx+30*u+i*(aw+24*u)
        rr(d,[ax,ay,ax+aw,ay+150*u],radius=int(38*u),fill=(255,255,255,245))
        if kind=="cam": camera_icon(d,ax+aw/2,ay+56*u,int(34*u),NAVY)
        else: mic_icon(d,ax+aw/2,ay+56*u,int(32*u),NAVY)
        f=SB(int(29*u)); d.text((ax+aw/2-d.textlength(lab,font=f)/2,ay+102*u),lab,font=f,fill=INK)
    # meta
    my=ay+182*u
    rr(d,[sx+30*u,my,sx+sw-30*u,my+150*u],radius=int(38*u),fill=(255,255,255,245))
    d.text((sx+62*u,my+26*u),"Viaje a Roma",font=B(int(32*u)),fill=INK)
    d.text((sx+sw-190*u,my+28*u),"525 / 600 €",font=SB(int(29*u)),fill=NAVY)
    rr(d,[sx+62*u,my+92*u,sx+sw-62*u,my+118*u],radius=int(13*u),fill=(221,231,232))
    rr(d,[sx+62*u,my+92*u,sx+62*u+(sw-124*u)*0.875,my+118*u],radius=int(13*u),fill=GOLD)
    # píldora navegación
    ny=sy+shh-118*u
    rr(d,[sx+52*u,ny,sx+sw-52*u,ny+88*u],radius=int(44*u),fill=(255,255,255,242))
    rr(d,[sx+66*u,ny+12*u,sx+66*u+104*u,ny+76*u],radius=int(32*u),fill=NAVY)
    for i in range(4):
        ccx=sx+66*u+52*u+i*112*u
        col=GOLDL if i==0 else (120,145,152)
        d.ellipse([ccx-11*u,ny+33*u,ccx+11*u,ny+55*u],fill=col)
    return y0+h

def receipt(img,cx,cy,w=430,rot=-4):
    h=int(w*1.42); k=w/430.0
    card=Image.new("RGBA",(w+80,h+80),(0,0,0,0)); d=ImageDraw.Draw(card)
    x0,y0=40,40
    rr(d,[x0,y0,x0+w,y0+h],radius=26,fill=(252,250,244,255))
    # borde dentado inferior
    for i in range(14):
        tx=x0+14+i*(w-28)/13
        d.polygon([(tx-13,y0+h-2),(tx+13,y0+h-2),(tx,y0+h+20)],fill=(252,250,244,255))
    d.text((x0+w/2-d.textlength("MERCADONA",font=XB(int(44*k)))/2,y0+44*k),"MERCADONA",font=XB(int(44*k)),fill=INK)
    d.text((x0+w/2-d.textlength("Ticket de compra",font=MD(int(30*k)))/2,y0+104*k),"Ticket de compra",font=MD(int(30*k)),fill=(110,125,130))
    items=[("Leche entera","1,15 €"),("Pan de molde","1,35 €"),("Huevos x12","2,90 €"),
           ("Aceite de oliva","8,75 €"),("Pollo entero","7,42 €"),("Verdura y fruta","20,60 €")]
    yy=y0+178*k
    for name,price in items:
        d.text((x0+42*k,yy),name,font=MD(int(31*k)),fill=(52,72,80))
        d.text((x0+w-42*k-d.textlength(price,font=MD(int(31*k))),yy),price,font=MD(int(31*k)),fill=(52,72,80))
        yy+=56*k
    d.line([(x0+42*k,yy+8*k),(x0+w-42*k,yy+8*k)],fill=(200,205,200),width=3)
    d.text((x0+42*k,yy+34*k),"TOTAL",font=XB(int(40*k)),fill=INK)
    d.text((x0+w-42*k-d.textlength("42,17 €",font=XB(int(44*k))),yy+30*k),"42,17 €",font=XB(int(44*k)),fill=INK)
    card=card.rotate(rot,expand=True,resample=Image.BICUBIC)
    sh=Image.new("RGBA",img.size,(0,0,0,0))
    sil=Image.new("RGBA",card.size,(0,0,0,0)); sil.paste((3,16,22,150),(0,0),card.split()[3])
    sh.alpha_composite(sil.filter(ImageFilter.GaussianBlur(22)),
                       (int(cx-card.width/2),int(cy-card.height/2)+24))
    img.alpha_composite(card,(int(cx-card.width/2),int(cy-card.height/2)))

def expense_card(img,cx,cy,w=760):
    h=250; x0,y0=int(cx-w/2),int(cy-h/2)
    glass(img,[x0,y0,x0+w,y0+h],radius=48,fill=(255,255,255,244),outline=(255,255,255,255))
    d=ImageDraw.Draw(img)
    d.ellipse([x0+44,y0+44,x0+156,y0+156],fill=(232,243,244))
    camera_icon(d,x0+100,y0+102,38,NAVY)
    d.text((x0+196,y0+48),"Mercadona",font=XB(52),fill=INK)
    d.text((x0+196,y0+122),"Supermercado · Hoy",font=MD(36),fill=(104,124,131))
    t="-42,17 €"; f=XB(56)
    d.text((x0+w-48-d.textlength(t,font=f),y0+52),t,font=f,fill=INK)
    check(img,x0+w-84,y0+h-58,34)

def chat(img,cx,top,w=840):
    d=ImageDraw.Draw(img); x0=int(cx-w/2)
    # usuario (dorado, derecha)
    bw=int(w*0.82); bx=x0+w-bw
    glass(img,[bx,top,bx+bw,top+210],radius=52,fill=GOLD+(255,),outline=GOLDL+(255,))
    d=ImageDraw.Draw(img)
    t=wrap("¿Me puedo permitir unas zapatillas de 80 €?",SB(46),bw-96,d)
    text_c(img,bx+bw/2,top+38,t,SB(46),fill=INK,spacing=10)
    # asistente (cristal, izquierda)
    ay=top+252; aw=int(w*0.88)
    glass(img,[x0,ay,x0+aw,ay+300],radius=52,fill=(255,255,255,36),outline=(255,255,255,96))
    d=ImageDraw.Draw(img)
    lg=LOGO.resize((64,64),Image.LANCZOS); img.alpha_composite(lg,(x0+40,ay+38))
    d.text((x0+124,ay+50),"Cofre",font=B(38),fill=GOLDL)
    t=wrap("Sí. Te quedan 312 € este mes y tu meta va en camino.",MD(44),aw-96,d)
    yy=ay+128
    for ln in t.split("\n"):
        d.text((x0+48,yy),ln,font=MD(44),fill=CREAM); yy+=60
    return ay+300

def save(img,name):
    p=os.path.join(BASE,name); img.convert("RGB").save(p,quality=95)
    print(name,img.size)

# ---------- PERFIL 1080x1080 ----------
img=scene(1080,1080)
paste_logo(img,540,540,780)
save(img,"perfil.png")

# ---------- FOTO 1 · LANZAMIENTO 1080x1350 ----------
img=scene(1080,1350)
paste_logo(img,540,168,190)
eyebrow(img,540,300,"NUEVA APP DE AHORRO")
text_c(img,540,420,"Ya está aquí\nCofre",XB(118),spacing=8)
text_c(img,540,700,"Tu dinero, de un vistazo.\nSin complicaciones.",MD(46),fill=SOFT,spacing=10)
phone(img,540,880,w=470)
save(img,"foto-1-lanzamiento.png")

# ---------- FOTO 2 · TICKET ----------
img=scene(1080,1350)
eyebrow(img,540,84,"FOTO DEL TICKET")
text_c(img,540,196,"Haz una foto\nal ticket.",XB(104),spacing=8)
text_c(img,540,452,"Cofre rellena el gasto por ti:\nimporte, tienda y categoría.",MD(44),fill=SOFT,spacing=10)
receipt(img,540,848,w=372)
expense_card(img,540,1215,w=820)
save(img,"foto-2-ticket.png")

# ---------- FOTO 3 · ASISTENTE ----------
img=scene(1080,1350)
eyebrow(img,540,96,"ASISTENTE")
text_c(img,540,212,"Pregúntale\na tu dinero",XB(104),spacing=8)
text_c(img,540,478,"Responde con tus datos,\ntambién por voz.",MD(44),fill=SOFT,spacing=10)
chat(img,540,632,w=880)
paste_logo(img,540,1272,132)
save(img,"foto-3-asistente.png")

# ---------- ESCENAS DE VÍDEO 1080x1920 ----------
def vscene(name,draw_fn):
    img=scene(1080,1920); draw_fn(img); footer(img,1080,1920)
    save(img,os.path.join("escenas",name)); return img

# Vídeo 1 · presentación
vscene("v1-1.png",lambda i:(paste_logo(i,540,560,430),
    text_c(i,540,880,"Ya está aquí\nCofre",XB(132),spacing=10),
    text_c(i,540,1230,"La app para controlar tu dinero\nsin complicaciones",MD(50),fill=SOFT,spacing=12)))
vscene("v1-2.png",lambda i:(text_c(i,540,300,"De un vistazo,\ncuánto te queda",XB(96),spacing=10),
    phone(i,540,620,w=560)))
vscene("v1-3.png",lambda i:(text_c(i,540,320,"Apunta un gasto\nen segundos",XB(96),spacing=10),
    glass(i,[140,700,940,1180],radius=64),
    text_c(i,540,790,"Café con leche",SB(58),fill=SOFT),
    text_c(i,540,880,"2,50 €",XB(150)),
    check(i,540,1120,52)))
vscene("v1-4.png",lambda i:(text_c(i,540,300,"O haz una foto\nal ticket",XB(96),spacing=10),
    receipt(i,540,1010,w=460)))
vscene("v1-5.png",lambda i:(paste_logo(i,540,620,400),
    text_c(i,540,940,"Síguenos",XB(110)),
    text_c(i,540,1090,"@cofre.app",XB(96),fill=GOLDL),
    text_c(i,540,1260,"Muy pronto, en tu móvil",MD(54),fill=SOFT)))

# Vídeo 2 · ticket
vscene("v2-1.png",lambda i:(text_c(i,540,560,"¿Cansado de apuntar\nlos gastos a mano?",XB(92),spacing=12),
    text_c(i,540,880,"Hay una forma\nmucho más fácil",MD(56),fill=SOFT,spacing=12)))
def v2_2(i):
    text_c(i,540,300,"Haz una foto\nal ticket",XB(104),spacing=10)
    receipt(i,540,1050,w=480)
    d=ImageDraw.Draw(i)
    # esquinas de encuadre de cámara
    x0,y0,x1,y1=210,640,870,1470; L=110; col=GOLDL
    for (x,y,dx,dy) in [(x0,y0,1,1),(x1,y0,-1,1),(x0,y1,1,-1),(x1,y1,-1,-1)]:
        d.line([(x,y),(x+dx*L,y)],fill=col,width=14)
        d.line([(x,y),(x,y+dy*L)],fill=col,width=14)
vscene("v2-2.png",v2_2)
vscene("v2-3.png",lambda i:(text_c(i,540,380,"Cofre detecta el importe,\nla tienda y la categoría",XB(80),spacing=12),
    expense_card(i,540,900,w=880),
    text_c(i,540,1180,"Tú solo confirmas",SB(64),fill=GOLDL)))
vscene("v2-4.png",lambda i:(paste_logo(i,540,640,400),
    text_c(i,540,960,"Así de fácil",XB(110)),
    text_c(i,540,1120,"Cofre · Tu dinero, de un vistazo",MD(52),fill=SOFT),
    text_c(i,540,1240,"@cofre.app",SB(56),fill=GOLDL)))

# Vídeo 3 · asistente
vscene("v3-1.png",lambda i:(text_c(i,540,600,"Antes de comprar,\npregúntale a Cofre",XB(92),spacing=12),
    text_c(i,540,930,"«¿Me lo puedo permitir?»",XB(84),fill=GOLDL)))
vscene("v3-2.png",lambda i:(text_c(i,540,320,"Responde con\ntus datos",XB(100),spacing=10),
    chat(i,540,700,w=880)))
def v3_3(i):
    text_c(i,540,380,"También por voz",XB(104))
    glass(i,[290,720,790,1220],radius=250,fill=(255,255,255,26),outline=(255,255,255,90))
    mic_icon(ImageDraw.Draw(i),540,970,150,GOLDL)
    text_c(i,540,1330,"Sin tocar nada.\nComo hablar con una persona.",MD(52),fill=SOFT,spacing=12)
vscene("v3-3.png",v3_3)
vscene("v3-4.png",lambda i:(paste_logo(i,540,640,400),
    text_c(i,540,960,"Cofre",XB(120)),
    text_c(i,540,1120,"Ahorra sin pensar",MD(60),fill=SOFT),
    text_c(i,540,1240,"@cofre.app",SB(56),fill=GOLDL)))

# ---------- PORTADAS (covers) 1080x1920 ----------
for src,dst in [("escenas/v1-1.png","portada-1-presentacion.png"),
                ("escenas/v2-2.png","portada-2-ticket.png"),
                ("escenas/v3-1.png","portada-3-asistente.png")]:
    Image.open(os.path.join(BASE,src)).save(os.path.join(BASE,dst))
    print(dst)
print("OK")

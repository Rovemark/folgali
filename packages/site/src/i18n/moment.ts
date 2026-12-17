import type { Locale } from '@/lib/i18n-base'

interface MomentTexts {
  create: string
  help: string
  view: string
  photoHelp: string
}

export const momentTexts: Record<Locale, MomentTexts> = {
  pt: { create: 'Criar Momento', help: 'Adicione uma foto e uma legenda. Aparece em Momentos por 24 horas e continua como postagem.', view: 'Ver Momentos', photoHelp: 'Uma imagem em JPEG, PNG ou WebP, de até 15 MB. Ela é reduzida no seu aparelho e sai sem os dados escondidos no arquivo.' },
  en: { create: 'Create a Moment', help: 'Add a photo and a caption. It appears in Moments for 24 hours and stays as a post.', view: 'View Moments', photoHelp: 'One image in JPEG, PNG or WebP, up to 15 MB. It is reduced on your device and leaves without the data hidden in the file.' },
  es: { create: 'Crear Momento', help: 'Añade una foto y un texto. Se verá en Momentos durante 24 horas y seguirá como publicación.', view: 'Ver Momentos', photoHelp: 'Una imagen en JPEG, PNG o WebP, de hasta 15 MB. Se reduce en tu dispositivo y sale sin los datos ocultos en el archivo.' },
  fr: { create: 'Créer un Moment', help: 'Ajoutez une photo et une légende. La publication apparaît dans Moments pendant 24 heures et reste publiée ensuite.', view: 'Voir les Moments', photoHelp: 'Une image en JPEG, PNG ou WebP, de 15 MB maximum. Elle est réduite sur votre appareil et part sans les données cachées dans le fichier.' },
  de: { create: 'Moment erstellen', help: 'Füge ein Foto und eine Bildunterschrift hinzu. Der Beitrag erscheint 24 Stunden lang in Momente und bleibt danach veröffentlicht.', view: 'Momente ansehen', photoHelp: 'Ein Bild in JPEG, PNG oder WebP, bis 15 MB. Es wird auf deinem Gerät verkleinert und geht ohne die in der Datei versteckten Daten raus.' },
  it: { create: 'Crea un Momento', help: 'Aggiungi una foto e una didascalia. Appare nei Momenti per 24 ore e rimane come post.', view: 'Vedi Momenti', photoHelp: 'Un’immagine in JPEG, PNG o WebP, di 15 MB al massimo. Viene ridotta sul tuo dispositivo e parte senza i dati nascosti nel file.' },
  nl: { create: 'Moment maken', help: 'Voeg een foto en een bijschrift toe. Het verschijnt 24 uur in Momenten en blijft als bericht staan.', view: 'Momenten bekijken', photoHelp: 'Eén afbeelding in JPEG, PNG of WebP, tot 15 MB. Die wordt op je apparaat verkleind en gaat weg zonder de gegevens die in het bestand verborgen zitten.' },
  ja: { create: 'モーメントを作成', help: '写真と説明文を追加してください。モーメントには24時間表示され、その後も投稿として残ります。', view: 'モーメントを見る', photoHelp: 'JPEG、PNG、WebPの画像を1枚、15 MBまで。画像はお使いの端末で縮小され、ファイルに埋め込まれた情報を除いて送信されます。' },
  ko: { create: '모먼트 만들기', help: '사진과 설명을 추가하세요. 모먼트에 24시간 동안 표시되고 이후에도 게시물로 남습니다.', view: '모먼트 보기', photoHelp: 'JPEG, PNG 또는 WebP 이미지 1장, 최대 15 MB까지 올릴 수 있습니다. 이미지는 기기에서 크기가 줄어들고, 파일에 숨은 정보는 빠진 채로 전송됩니다.' },
  zh: { create: '创建瞬间', help: '添加一张照片和说明。内容会在瞬间中展示24小时，之后仍作为帖子保留。', view: '查看瞬间', photoHelp: '1 张 JPEG、PNG 或 WebP 图片，不超过 15 MB。图片会先在你的设备上缩小，并去掉文件里隐藏的数据再发出。' },
  ru: { create: 'Создать момент', help: 'Добавьте фото и подпись. В разделе «Моменты» запись видна 24 часа, затем она останется как публикация.', view: 'Смотреть моменты', photoHelp: 'Одно изображение в JPEG, PNG или WebP, до 15 MB. Оно уменьшается на вашем устройстве и уходит без данных, скрытых в файле.' },
  ar: { create: 'إنشاء لحظة', help: 'أضف صورة وتعليقًا. تظهر في اللحظات لمدة 24 ساعة وتبقى كمنشور.', view: 'عرض اللحظات', photoHelp: 'صورة واحدة بصيغة JPEG أو PNG أو WebP بحجم لا يتجاوز 15 MB. تُصغَّر على جهازك وتُرسل من دون البيانات المخفية في الملف.' },
}

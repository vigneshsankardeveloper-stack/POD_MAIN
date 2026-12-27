import Icon from "@/components/Icon";

/** The picture fields the store API gives for a product. */
export interface Picture {
  mockupImage?: string | null; // finished picture of the design on the product
  baseImage?: string | null;   // blank product photo
  image?: string | null;       // the design
  printBox?: { x: number; y: number; w: number; h: number } | null;
}

// A product as customers see it: the finished mockup when there is one, else the design placed on the blank photo.
export default function ProductPicture({ picture, className = "" }: { picture?: Picture | null; className?: string }) {
  const box = picture?.printBox;
  return (
    <span className={`product-pic ${className}`.trim()} aria-hidden="true">
      {picture?.mockupImage ? <span><img src={picture.mockupImage} alt="" /></span>
        : picture?.baseImage ? (
          <span>
            <img src={picture.baseImage} alt="" />
            {picture.image && box && <img className="art" src={picture.image} alt="" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} />}
          </span>
        ) : <Icon name="shirt" size={22} strokeWidth={1.5} />}
    </span>
  );
}

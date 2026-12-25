import Header from '@/components/public/layout/Header';
import { Footer } from '@/components/public/layout/Footer';
import { NoiDung404 } from '@/components/public/NoiDung404';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#1C130D] text-[#e3d2c1] selection:bg-[#F2C14E] selection:text-black flex flex-col justify-between">
      <Header scrolled={true} />
      <main className="flex-1 flex flex-col">
        <NoiDung404 />
      </main>
      <Footer />
    </div>
  );
}

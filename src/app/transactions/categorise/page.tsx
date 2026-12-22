import { CategoryFiller } from "@/components/categorise/category-filler";
import { getUncategorised } from "@/lib/categorise";
import { getWorkspace } from "@/lib/workspace";

export default async function CategorisePage() {
  const workspace = await getWorkspace();
  return (
    <main className="pb-6">
      <CategoryFiller groups={await getUncategorised(workspace.id)} />
    </main>
  );
}

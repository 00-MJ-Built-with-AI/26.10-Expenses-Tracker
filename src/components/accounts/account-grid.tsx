"use client";

import { AccountPanel } from "./account-panel";
import { Grip, lifted, useSortable } from "@/components/ui/sortable";
import { cn } from "@/lib/cn";
import type { AccountOverview } from "@/lib/accounts";

/** Every account, in the order you drag them into — which every picker follows. */
export function AccountGrid({ accounts }: { accounts: AccountOverview[] }) {
  const sort = useSortable("Account", accounts.map((account) => account.id));
  const byId = new Map(accounts.map((account) => [account.id, account]));

  return (
    <div className="card-columns">
      {sort.order.map((id) => {
        const account = byId.get(id);
        return account ? (
          <div key={id} {...sort.item(id)} className={cn("rounded-2xl", lifted(sort, id))}>
            <AccountPanel account={account} grip={<Grip sort={sort} id={id} />} />
          </div>
        ) : null;
      })}
    </div>
  );
}
